# Future suggestions: from "charming taster" to "credible survey-firm trainer"

Status: PLAN ONLY. No source file was edited, nothing was built or run. The asset-replacement plan already lives in `suggestions.md` (textures, models, lamps, trees); this document does not repeat it and only points to it where the visual fixes overlap (WP15).

Grounding (what exists today, read before writing this plan):
- Sensors: `src/engine/survey/sensors.js` holds one fixed `depth` per instrument (GPR 5, mag 25, gamma 0.5, EMI 6, res 15, IP 12, seis 30, grav 40 m), a footprint per mount (hand/rover/drone), speed, rate, battery drain; resistivity, IP, seismic and gravity have `noDrone`; gravity allows rover, plane2, plane6.
- Survey loop: `survey.js`, `grid.js`, `analysis.js`, `findings.js` (joint findings: names a mineral only when several instruments agree, blanks rule out bodies, suggests the next instrument), `platforms.js`, `render.js`, `models.js`, `geology.js`.
- Business: `gameplay/aorvis.js` + `aorvis/{model,survey,field}.js` (RJD contract, 10% territory cap, desks, SG covers five desks, 2:00-3:00 crew quote, USB hand-over, Processing 4 s, QA/QC stamp, AI analysis, report). `gameplay/ats.js` + `ats/{model,pricing,clients,crew,plan}.js` (work orders, excavation, invoices; `BILLING.survey` = mobilisation 1,800 + area x per-km2 x mount factor 1 / 1.35 / 1.6 / 1.9 / 2.2; excavation = 3,500 + 2,200 per deposit + 45 per machine-second; `PREMIUM` 1.5 on ore value; four clients with one shared flow OFFER > ACCEPTED > SURVEYED > EXCAVATED > REPORTED > PAID, `CLIENT_MAX_PCT` 5). `gameplay/shms.js` + `shms/` (bridge monitoring). `gameplay/mayors.js` + `mayor/model.js`.
- UI: `src/components/Hud.jsx`, `Survey.jsx` (601 lines), `Screens.jsx`, `Game.jsx`; the README controls table lists about 30 actions, many for the submarine and diving.
- World rules: README "15-minute shift" re-rolls unfound deposits; excavator dig 15-40 s.

Design principle for the whole plan: the engine keeps ONE truth (hidden geology). Every realism feature below is a layer on top of that truth (what an instrument can measure, what it costs, how long it takes), never a second simulation.

---

## 1. Goal and customer promise

1. Who we want to satisfy: students, early-career surveyors/geophysicists, and curious players such as the civil engineer who wrote the review, who want to feel what a survey firm does day to day.
2. Promise: "In five minutes you run a real survey job; in an hour you understand why surveys cost what they cost and why a negative result is still worth paying for."
3. Satisfied means: a newcomer knows the next step at all times (clarity 3 to 8), an expert does not wince at methods (realism 4 to 7), the back office feels like work with consequences (business depth 5 to 8), and it stays fun (fun 6 to 8, never lower).
4. Not a goal: a certified training tool or a GIS replacement. We aim for "plausible and teachable", with a Realistic mode for those who want more.
5. Targets after Release 3: persona re-review scores of realism 7, fun 7+, clarity 8, visuals 8, business depth 8.

---

## 2. Feedback triage

Legend: Cat = category (CLR clarity, REA realism, BUS business depth, VIS visuals, UI). Decision: keep / fix / rethink. Pri: P0 now, P1 next, P2 later. Effort: S under 2 days, M up to 2 weeks, L over 2 weeks.

| # | Feedback point | Cat | Decision | Pri | Eff | Touches |
|---|---|---|---|---|---|---|
| 1 | Joint-findings logic (findings.js) is liked | REA | keep (extend with depth/line coverage) | P0 | S | survey/findings.js |
| 2 | SHMS bridge-monitoring is closest to civil work | BUS | keep, add a second SHMS job type later | P2 | M | gameplay/shms.js, shms/ |
| 3 | AORVIS desk structure liked | BUS | keep, make desks real tasks | P1 | L | aorvis.js, aorvis/ |
| 4 | Unpaid bills block work (cash-flow lesson) | BUS | keep, extend into full finance view | P1 | M | ats/model.js |
| 5 | Evening city look liked | VIS | keep; protect when fixing night exposure | P0 | S | world/sky.js |
| 6 | Ore invisible until dug liked | REA | keep; add geology map to consult | P2 | M | survey/geology.js |
| 7 | ~30 keys, half submarine/diving | CLR/UI | fix: context-aware key hints, collapsible panel | P0 | S | Hud.jsx, input.js |
| 8 | Overlapping notices and panels | UI | fix: one message tray, panel manager | P0 | M | Hud.jsx, Survey.jsx, Screens.jsx, globals.css |
| 9 | No first-five-minutes guidance | CLR | fix: tutorial + current-objective line | P0 | M | Game.jsx, Hud.jsx, new objective module |
| 10 | Contracts / work orders / client jobs / Mayor / RJD referrals scattered | CLR | rethink: one Jobs board (single list, one status vocabulary) | P1 | M | aorvis/model.js, ats/clients.js, mayor/model.js, Hud.jsx |
| 11 | Jargon (TMI, K-Th-U, chargeability, Bouguer) and invented names (CAT, PRJ, AI Engineer desk) | CLR | fix: glossary + tooltips, plain names first | P0 | S | sensors.js (product, desc), Survey.jsx |
| 12 | Fixed instrument depths arbitrary | REA | fix: depth depends on setup (spacing/frequency/height) | P1 | M | sensors.js, survey.js |
| 13 | Res/IP/seis are walk-and-log; really stop-and-measure | REA | fix: station-based measurement | P1 | M | survey.js, grid.js, sensors.js |
| 14 | Rover/drone multipliers with no station-time penalty | REA | fix: platform time/cost model | P1 | S | platforms.js, pricing.js |
| 15 | Drone footprints too small; drone GPR unrealistic | REA | fix: remove or flag drone GPR; rescale | P0 | S | sensors.js |
| 16 | Gravimeter on plane/rover not credible | REA | fix: ground-only gravity with loop, airborne gravity as a premium special | P1 | M | sensors.js, platforms.js |
| 17 | Plane height fixed 30 m for both aircraft | REA | fix: altitude is a planner parameter | P1 | M | platforms.js, survey.js |
| 18 | No line planning, tie lines, overlay, gap warnings | REA | fix: survey planner | P0 | L | survey.js, grid.js, render.js, Survey.jsx, aorvis/survey.js |
| 19 | 15-minute shift contradicts re-surveying | REA | rethink: Arcade-only; Realistic mode keeps ground static | P0 | S | mineralSpread.js, ore.js, config.js |
| 20 | Confidence % arbitrary | REA | fix: derive from coverage, noise, agreement, line spacing | P1 | M | analysis.js, findings.js |
| 21 | No depth-estimation method shown | REA | fix: show method (Werner/Euler/inversion-lite) with error bar | P2 | M | analysis.js, render.js |
| 22 | Link distance fixed 26 m for all platforms | REA | fix: per-platform telemetry range | P1 | S | platforms.js, drive.js |
| 23 | Processing/QA/AI are timed delays | BUS | fix: tasks with inputs and visible outputs | P1 | L | aorvis/survey.js, aorvis.js, Survey.jsx |
| 24 | Crew/ETA fixed 2-3 min | BUS | fix: from area, line-km, distance, crew size | P1 | S | ats/crew.js, aorvis/model.js |
| 25 | One NPC (SG) covers five desks | CLR/BUS | fix: distinct staff, or visible role-swap | P2 | M | agents/npcs.js, aorvis.js |
| 26 | No base station / GNSS / diurnal correction | REA | fix: base-station mechanic | P1 | M | survey.js, new correction module |
| 27 | AI engineer in 5-6 s is a gimmick | BUS | rethink: "Interpretation assistant", slower, shows reasoning | P1 | S | aorvis/survey.js |
| 28 | Pricing by area, not line-km | BUS | fix | P0 | S | ats/pricing.js |
| 29 | Mobilisation 1,800 too low | BUS | fix (distance- and crew-based) | P0 | S | ats/pricing.js |
| 30 | Airborne mag 1.9-2.2x ground | BUS | fix: cheaper per km2 beyond a size, dearer to mobilise | P0 | S | ats/pricing.js |
| 31 | No crew/fuel/equipment costs, no profit view | BUS | fix | P1 | M | ats/model.js, Hud.jsx |
| 32 | Excavation 15-40 s; no shoring/dewatering/spoil/assay/grade | REA/BUS | fix: time model + grade | P1 | M | survey/excavator.js, ats/model.js |
| 33 | Tax 2% flat, police at 250 | BUS | rethink: compliance desk | P1 | M | ats/model.js, mayor/model.js |
| 34 | Client jobs pay 1.5x ore value with guaranteed deposit; clients identical | BUS | rethink: data-buying jobs, negative results, distinct clients | P1 | M | ats/clients.js |
| 35 | No deadlines, penalties, reputation, tenders | BUS | fix | P1 | M | ats/clients.js, aorvis/model.js |
| 36 | No permits, land access, airspace | BUS | fix (light) | P2 | M | new compliance module |
| 37 | No weather limits | REA | fix | P2 | M | world/sky.js, platforms.js |
| 38 | No staff hiring/fatigue, maintenance/calibration | BUS | fix | P2 | L | ats/crew.js, new equipment module |
| 39 | No report templates / GIS export | BUS | fix | P2 | M | aorvis/survey.js, Survey.jsx |
| 40 | Safety only PPE | BUS | fix: toolbox talk, hazards, incident record | P2 | M | aorvis.js, compliance module |
| 41 | No desktop study / ground-truthing feedback | REA | fix | P2 | L | geology.js, excavator.js, ats |
| 42 | Construction yard flat and sparse | VIS | fix (see suggestions.md phase 3/5) | P2 | M | world/construction.js, props.js |
| 43 | Six-lane empty highway at remote airbase | VIS | fix: narrow to two lanes | P1 | S | world/roads.js, roadplan.js |
| 44 | Rig at night nearly black | VIS | fix: exposure floor + work lights | P0 | S | world/sky.js, textures.js, hub/rig files |
| 45 | Unidentified big blue prisms in the yard | VIS | fix: identify (label) or replace with containers/tanks | P0 | S | world/construction.js |
| 46 | Nothing looks like ore, no outcrop/geology map | REA | keep invisibility; add desktop geology map | P2 | M | geology.js, minimap.js |
| 47 | Too many panels, overlaps | UI | fix (see #8) | P0 | M | as #8 |
| 48 | All-caps text tiring | UI | fix: sentence case, caps only for tags | P0 | S | globals.css, Hud.jsx, sensors.js strings |
| 49 | Keyboard only, no touch survey flow | UI | fix: touch/controller survey flow | P2 | L | input.js, Survey.jsx, Game.jsx |
| 50 | Semi-transparent panels unreadable on bright scenes | UI | fix: opaque panel option, contrast | P0 | S | globals.css |

Note on #49: the README already lists touch and gamepad for movement; the gap is the survey, equipment and desk flows only.

---

## 3. Work packages (recommended order)

### WP1. Onboarding, objective line, controls cleanup (P0, M)
Objective: a newcomer finishes a first paid survey in under 10 minutes without reading the README.
Player sees: a single "Current objective" line under the top bar ("Go to the AORVIS office and press I at RJD"), a guided first job, and a controls panel that shows only what is useful here.
Design:
- Objective engine: a tiny state machine reading existing state (has contract, sensor chosen, area drawn, field team out, raw data collected, report submitted, paid). Each state has one sentence and an on-map marker. Completed steps tick off.
- Guided first job (the "Walk-through contract"): fixed small 1-hectare area, hand GPR + hand magnetometer, a deposit guaranteed, costs waived. Skippable. Ends with the player holding a first report and a first invoice.
- Controls panel: collapsed by default into "H for help"; context groups (Walking, Survey, Office, Vehicle, Water). Submarine/dive keys only appear within 40 m of water or when scuba/sub is active. Show max 6 hints at once.
- Glossary: every instrument and product name gets a one-line plain description and a "what it tells you" line (TMI = total magnetic intensity map; K-Th-U = potassium-thorium-uranium radiometric; chargeability = how well rock stores electric charge; Bouguer = gravity with terrain removed).
Dependencies: none. Risks: scripted flow breaks if state is altered mid-way; keep it resumable by reading state, never by step counter. Test: unit test the objective state machine against saved states; UAT run from a fresh save to first payment; 3 naive playtesters. Success: median time to first survey under 4 min, first paid contract under 12 min, 80% finish the walk-through.

### WP2. UI declutter and readability (P0, M)
Objective: never two things competing for the same screen area.
Player sees: one message tray (stack of at most 3 toasts, older collapse to a bell log), a panel manager (one big panel at a time, others minimise), sentence-case text, optional opaque panels.
Design:
- Message tray with priorities: critical (stays, e.g. unpaid bill, air low), normal (6 s), info (3 s, only in log). Same message dedupes with a counter.
- Panel manager: Survey, Map, Equipment, Jobs, Finance, Help register with a slot; opening one docks the others to a tab strip.
- Typography: sentence case; uppercase only for 3-4 letter tags. Panel backgrounds default 92% opaque with a dark-text-on-light or light-on-dark pair chosen by contrast check; an "Accessible panels" toggle at 100%.
- Text scale setting (90/100/115/130%).
Dependencies: WP1 for the help panel. Risks: regressions across many components; do it behind a flag first. Test: screenshot suite at bright day, evening, night, at 1280x720 and phone width; no overlap check by bounding boxes in UAT. Success: zero overlapping panels in the screenshot set; persona clarity up by 2.

### WP3. Survey planner (lines, spacing, altitude, gaps) (P0, L)
Objective: the player designs the survey before flying or walking it, like a real survey.
Player sees: a planning step after the territory is drawn: pick line spacing, heading, tie-line spacing, altitude (aircraft) and see the flight-line overlay on the map with line-km, estimated time and cost; after collection, gaps show as hatched cells and the report warns "3 gaps, 4% uncovered".
Design:
- Defaults by purpose: reconnaissance = spacing 100 m; detailed = 25 m; target-scale = 10 m. Rule of thumb enforced as guidance: spacing no wider than about 1.5x target half-width, otherwise findings.js lowers confidence ("target could fall between lines").
- Heading: default perpendicular to the dominant geology strike (hint text); player can rotate in 15 degree steps. Tie lines at 10x spacing, perpendicular, required for mag/gravity levelling (WP6).
- Altitude: aircraft clearance 30 to 120 m. Lower = better resolution, smaller swath, higher cost and a terrain-clearance warning. Plane2 and Plane6 differ: Plane2 min 60 m and slower; Plane6 min 100 m and faster. Drone 10 to 60 m. Resolution factor = 1 / altitude for mag and radiometrics (radiometrics count rate drops steeply above 100 m).
- Line-km = sum of line lengths inside the polygon, from spacing and heading (area / spacing + tie lines).
- Gap detection: rasterise travelled path with the footprint; cells not within half a spacing of a line are gaps; list gap count and area; one-click "Re-fly gaps" adds infill lines at an extra cost.
- Overlay: flight/walk lines drawn on the map and in 3D (thin lines) with arrows; completed segment turns solid.
Dependencies: WP1 (planner step must be explained), existing `grid.js`. Risks: scope creep into a GIS; keep it to parallel lines + ties. Test: unit tests for line generation (counts, clipping to polygon, heading rotation), gap raster tests, UAT of a full planned survey. Success: 90% of testers set spacing consciously; gap warnings fire when lines are skipped; persona realism +1.

### WP4. Instrument realism pass (P1, M)
Objective: methods behave like their real counterparts at game scale, not at textbook scale.
Design:
- Depth becomes derived: GPR depth = f(ground conductivity): dry sand up to 8 m, clay 1-2 m, with the 5 m default kept as "typical". Resistivity (Wenner/Schlumberger-like) depth ~ 0.2 x array length, array length chosen at the station (10/20/40 m). IP similar. Seismic depth ~ 0.25 x spread length. EMI depth = coil separation x 0.75 to 1.5 (two modes). Mag/gravity depth stays "source-dependent": the sensor does not have a depth, the interpretation does (see WP5/WP9 depth methods).
- Stop-and-measure for resistivity, IP, seismic: each station costs a setup time (res/IP 60 s game time, seismic 90 s plus shot) while the player stands still; the speed multiplier of platforms does not apply (rovers cannot place electrodes; only hand crews can). Mag, GPR, EMI, gamma stay walk-and-log.
- Platform time model: platform speed applies only to travel along lines; each line adds turn/transit time; a rover adds a setup penalty per line; a drone adds battery swaps (battery 20 min, swap 3 min).
- Drone: remove drone GPR (flag `noDrone`), drone footprints scaled to height (swath = 2 x altitude x tan(15 deg) for mag), drone mag and gamma and EMI-lite only.
- Telemetry/link range per platform: hand 0 (cabled), rover 150 m, drone 500 m (line of sight), plane 5 km. The fixed 26 m disappears.
- Confidence: replaced by a transparent score = coverage (40%) + instrument agreement (30%) + signal-to-noise vs noise floor (20%) + line spacing vs target size (10%). Shown as a bar with the four parts on hover, not as a bare number.
Dependencies: WP3 parameters. Risks: balance; keep 5-minute surveys possible. Test: unit tests per formula; golden-file test that a canned seed gives expected anomalies; balance playtest. Success: expert reviewer accepts instrument table; no instrument is strictly dominated.

### WP5. Depth estimation and interpretation display (P2, M)
Objective: the player sees how a depth number was obtained.
Design: for magnetics, show half-width (Peters/Werner-lite) estimate; for gravity, half-width rule; for resistivity/seismic, a simple 1D layer fit. The report states "Depth 18 m +/- 6 m (method: half-width, 1 profile)". More lines tighten the error bar. Test: depth error vs truth over 500 random seeds stays inside stated error 90% of the time. Success: persona sees a method name next to every depth.

### WP6. Gravity, base station, corrections (P1, M)
Objective: gravity and magnetics need the same discipline the real ones do.
Design:
- Base station (mag): a deployable instrument (cost per day) placed in a quiet spot inside the area; it logs diurnal drift (a smooth daily curve plus occasional "storm" spikes, stronger at midday). Survey data carries drift; "Apply diurnal correction" is a task at Data Processing (WP7). Without a base station the map shows banding between lines (visible stripes) and confidence drops; with it, banding disappears. Time-of-day uses the game clock.
- Gravity (ground only): stop-and-measure (each station 45 s settle + level the tripod), instrument drift (linear, 0.05 mGal/h simulated), mandatory base loop: start and end at base every 60-90 minutes of game time, else drift is uncorrected. Corrections applied in Processing: drift, latitude, free-air, Bouguer, terrain (needs the elevation grid, which the game has). Airborne gravity is a separate premium service (new mount "gravity aircraft"), priced several times higher, available only after a reputation threshold (WP12). Rover and plane2/6 are removed from the standard gravity mounts.
- Tie-line levelling for aeromagnetics: difference at line crossings reduces banding.
- GNSS: sensor has positional error unless a base is placed (metre-level vs centimetre); optional, shown as a "positioning" grade in the report.
Dependencies: WP3 (tie lines), WP7 (processing tasks). Risks: realism burden; hide behind Realistic mode (Arcade mode auto-corrects and shows "auto-corrected"). Test: unit tests for drift model and correction round trip (corrected data equals truth within noise); UAT with and without base. Success: players in Realistic mode place a base in 70% of mag jobs unprompted after the first hint.

### WP7. Pipeline as tasks (P1, L)
Objective: processing, QC and interpretation are actions with inputs and outputs.
Design (replacing the 4 s processing, stamp, and 5-6 s AI timers in `aorvis/survey.js`):
- Data QC desk (task): player inspects a plot of raw lines and flags spikes, dropouts, banding; auto-flagging is available and shows what it found. Score affects data quality grade A/B/C.
- Processing desk (task): ordered checklist of steps appropriate to the method (mag: despike, diurnal, levelling, IGRF removal, gridding; EM: drift; gravity: drift, Bouguer, terrain). Each step shows before/after thumbnails. Arcade mode: "Run all" with a 10 s progress; Realistic mode: player chooses and orders steps; skipping a step has a visible consequence.
- Interpretation: the "AI Engineer" becomes "Interpretation assistant": takes 20-60 s depending on data size, lists the evidence it used (instruments agreed, gaps, grade), and proposes targets that the player accepts/rejects; the player's decision, not the assistant's, goes in the report.
- QA/QC sign-off: checklist (coverage, spacing, correction applied, units/datum stated); failing items return the job to a desk with a note.
- Staff: separate NPC personalities per desk or a visible role-swap animation so five desks are not one person (cosmetic, P2).
Dependencies: WP3, WP6. Risks: tedium; mitigate with "auto" for each step after first success. Test: state-machine unit tests for desk transitions, UAT end-to-end, time study (a full job under 6 minutes of desk time in Arcade). Success: players can name what each desk did; "gimmick" comment disappears.

### WP8. Finance model (P0 pricing tweaks, P1 full model, M)
Objective: a visible profit-and-loss per job and per week.
Design:
- Price per line-km as the primary unit, area as secondary check. Proposed starting rates (USD, per line-km, ground hand-crew): mag 70, gamma 60, EMI 90, GPR 220, res/IP per station 55 (stop-and-measure), seismic per station 160, gravity per station 85. Airborne mag per line-km: 18 (plane6), 24 (plane2), drone 40; so airborne becomes cheaper per km2 on large blocks but has a high mobilisation.
- Mobilisation by platform and distance: base 4,500 ground crew + 9 per km from base; drone 2,500; plane2 12,000; plane6 28,000; gravity base kit add-on 1,500. (Replaces the flat 1,800.)
- Cost side (what the firm pays): crew day rate (geophysicist 520, technician 280, field hand 190, driver 210), vehicle 120/day plus fuel 0.35/km, instrument rental per day (mag 180, GPR 260, EMI 220, res/IP 380, seismic 450, gravity 420, base station 90), aircraft per flight hour (plane2 650, plane6 1,400), per diem 60 per head. Daily crew per job: 1 geophysicist + 1-2 technicians + 1 driver.
- Job time: line-km / (speed x hours-per-day 6 productive) = field days; field days drive the cost and the ETA (replaces the 2-3 minute quote): in game time 1 field day = 90 s of shown progress (compressed), so a 5-day job takes about 7.5 minutes of waiting at most, skippable via a "fast-forward field work" button.
- Quote formula: price = (cost + overhead 18%) x (1 + margin target 25%) adjusted by client type; the Chief Surveyor shows the cost build-up so the player learns margin. The player may edit the margin within bounds; too high lowers acceptance (WP9 tenders).
- Profit view: Finance panel with income, direct costs, overheads, net, cash, outstanding invoices; weekly (game-time) summary at the Accountant desk. Unpaid bills still block work (kept, now with interest 2% per week and a visible warning).
- Dependencies: WP3 (line-km). Risks: balance spiral; mitigate with a "beginner" cost multiplier of 0.5 in Arcade. Test: unit tests: price monotonic in line-km; margin at default settings in 10-35% for every sensor/mount; simulation of 200 random contracts shows no negative-cash deadlock. Success: persona business depth 8; 80% of playtesters can say which job lost money and why.

### WP9. Contracts, clients, reputation, deadlines, tenders (P1, M)
Objective: clients differ, results matter, one place to see all work.
Design:
- One Jobs board (a single list shared by AORVIS contracts, ATS work orders, client jobs, Mayor offers, RJD referrals) with status vocabulary: Offered, Quoted, Won, In field, Processing, Review, Delivered, Paid, Closed. Each row shows client, deadline, value, next step.
- Job types: (a) Data-only survey (client buys a deliverable: map + report; paid on delivery, negative results paid in full); (b) Target definition (survey + recommended drill/trench sites); (c) Survey + verification (excavation/trench included; pay with bonus if deposit confirmed); (d) Monitoring (SHMS-style recurring); (e) Compliance survey (utility/void/foundation for civil clients: GPR heavy). Guaranteed deposit is replaced by a probability (e.g. 35%); a "no target" result is a valid, paid outcome with a short "What this tells the client" note.
- Four clients with different traits: Mehta Metals (price sensitive, tenders, pays 45 days), D'Souza Industries (quality first, tight spec, pays 30), Iyer and Sons (small budgets, loyal, pays 15), Khan Resources (urgent, premium rate +25%, harsh penalties, pays 20). Traits drive deadline length, rate, spec (spacing max), payment terms, and tolerance for gaps.
- Deadlines and penalties: late delivery -2% per day to a cap of 15%; spec failure (spacing too wide) means a re-fly at your cost.
- Reputation: 0-100 per client plus a global score; moved by on-time (+3), quality grade A (+4), gap/spec failure (-6), late (-4), unpaid-bill block (-5). Reputation gates higher-value jobs, tender invitations, and airborne gravity. Decay slowly if idle.
- Tenders: two or three rival firms (named, with set strengths) bid against the player on bigger jobs; win chance depends on price vs rival, reputation, proposed spacing, schedule. Show the bid comparison after the result, so it teaches.
- Desktop quotation: quote step shows the line-km and day estimate (WP8).
Dependencies: WP8. Risks: too many menus; mitigate with the single Jobs board. Test: unit tests on state transitions, reputation arithmetic, tender probability bounds; save migration from the old `ats` job record; playtest of 30 jobs. Success: time to first paid contract under 12 minutes; persona says "clients feel different".

### WP10. Compliance desk: permits, airspace, safety, tax (P1/P2, M)
Objective: replace the 2% flat tax and the comedic police with a small, readable compliance layer.
Design:
- Compliance desk (at the Accountant or Admin desk) with four tabs: Tax, Permits, Airspace, Safety.
- Tax (game-realistic simplification): corporate tax 25% on positive quarterly profit; GST/VAT 18% on invoices charged and credited on purchases; payroll deductions shown on the staff cost line; royalty on extracted ore value 3-8% by mineral, paid by the client for client jobs and by the player for own ore. Quarterly filing task: confirm figures, pay; late pay adds interest. Arcade mode: auto-pay with a monthly summary.
- Permits and land access: jobs on private/protected land need a land-access letter (lead time 2-5 game days or a one-off fee); mining-lease territory may need a prospecting permit. Shown on the contract card as "Needs: land access, drone permit".
- Airspace: drone above 120 m, near the airbase or the city requires an airspace notice (NOTAM-like) filed a day ahead; plane work needs a flight plan and a ground-school briefing; violations cost reputation and fines. The remote airbase becomes the natural aircraft base.
- Safety management: pre-start toolbox talk (a 10-second task), PPE check (kept), hazard register (overhead lines, traffic, snakes in jungle, trench), incident record; an incident costs time and reputation; clean month bonus. The police at 250 is removed; fines go through compliance.
Dependencies: WP8, WP9. Risks: paperwork fatigue; limit to 1 click per item in Arcade. Test: unit tests for tax and VAT arithmetic and quarterly roll-over; UAT of a drone job with and without a notice. Success: a civil engineer persona accepts the compliance layer as "plausible"; no one quits at the desk.

### WP11. Excavation realism and ground-truthing loop (P1, M)
Objective: digging is a decision with time and cost, and the result feeds back to the interpretation.
Design:
- Time model: dig time (hours, shown compressed) = volume / productivity; volume = footprint x depth with batter 1:1 above 1.5 m; productivity 40 m3/h excavator, 15 m3/h hard rock needing breaker; shoring needed beyond 1.5 m (cost per m2) or benching; dewatering when the water table is shallower than target (pump per day); spoil haulage (trucks per 100 m3). A 3 m x 3 m x 4 m pit is about 2-3 hours machine time. Compressed on screen to 30-90 s, with a fast-forward.
- Cost: machine 140/h, operator 45/h, shoring 18 per m2, pump 90/day, haul 3 per m3.
- Sampling and assay: when a deposit is hit, the player takes a sample to the lab: grade (e.g. 0.8% Cu) from the hidden truth with noise, turnaround 1 game day, fee 60 per sample. Value uses grade x tonnage rather than the flat quantity.
- Ground-truthing loop: each excavated or drilled target stores "predicted vs found" (depth, type, grade). The report back to the client shows a hit/miss table; the player's hit rate feeds a per-instrument calibration display (e.g. "your mag depth estimates run 18% shallow") and reputation.
- Trenching vs drilling choices: trench to 3 m cheap, drill to 100 m expensive but certain (fixed-time job, 2 of 3 holes shown on a log).
Dependencies: WP8, WP5. Risks: more waiting; fast-forward and a cap on job time. Test: unit tests for the cost model; hit-rate bookkeeping; playtest. Success: players can explain why they chose trench over excavator; ground-truth table shown in 100% of closed jobs.

### WP12. Staff, crew and equipment management (P2, L)
Objective: a light "firm" layer.
Design: roster (hire/fire from 6 candidates with skill 1-5 and day rate), fatigue (productivity drops after 5 field days without rest, safety risk rises), training, equipment register (calibration due every 30 game days, maintenance wear, breakdown chance after due date, loan/rental), warehouse with the existing steel box as the visible stock. Reputation gate for hiring. Test: unit tests for fatigue and calibration; success: no more than 10% of players ignore the roster; calibration reminders do not stall the first 3 hours.

### WP13. Weather and conditions (P2, M)
Objective: weather is a real constraint.
Design: forecast on the field board (wind, rain, visibility, temperature). Limits: drone wind below 10 m/s, plane visibility above 5 km, GPR poor in rain/wet clay (depth halved), resistivity better in damp ground, gravity needs wind below 8 m/s, seismic noise rises with wind. A "weather hold" earns the crew standby cost (not zero). Uses the existing sky/day-night cycle. Test: unit tests on each limit; success: weather mentioned unprompted in persona review.

### WP14. Desktop study and report/GIS export (P2, M)
Objective: do homework before fieldwork and deliver professional products.
Design:
- Desktop study (before quote, optional but rewarded): geology map (a coarse, deliberately incomplete one), past drilling points, historical imagery, known faults; cost 400 and 1 game day; improves planner defaults and raises confidence if used. Gives the "outcrop/geology map" feedback without making ore visible.
- Report builder: choose a template (Reconnaissance, Detailed, Compliance), the report lists objective, method, parameters (spacing, heading, altitude, datum, units), QC grade, results, uncertainty, recommendations, limitations. The player edits recommendations from a menu.
- GIS export: Save/download GeoTIFF-like grid (ASCII grid, CSV) and shapefile-like points/lines (as GeoJSON for the browser), with datum (WGS84 / UTM), units, and a metadata sidecar. Client jobs ask for a specific format; mismatches are rework.
Dependencies: WP3, WP7. Test: export files opened in a GIS tool by hand once; success: persona can take a file out of the game.

### WP15. Visual fixes: night exposure, yard, highway, blue prisms (P0 for exposure and prisms, P1 rest, S to M)
Objective: no unexplained or unreadable places.
Design:
- Night exposure at the rig: add a minimum ambient floor and 3-4 work lights (floodlights with visible pools) at the rig and in the yard; keep the evening city look unchanged (guard by checking evening screenshots). Use the existing lamp pool in `ctx.lamps`.
- Blue prisms: identify what they are in code, then either label them as part of the yard (water tanks, fuel tanks with signs) or swap for shipping containers in varied colours; no unlabelled big boxes.
- Construction yard: add props (pallets, stacked pipes, cones, barriers, a cabin, a laydown area, signage) in instanced form; see `suggestions.md` phase 3 and 5 for the asset route; use no new draw-call-heavy meshes.
- Highway at the remote airbase: reduce the six lanes to two with a shoulder at the airbase approach; keep six lanes only where traffic justifies it (city expressway).
- Terrain/asset overhaul: continue under `suggestions.md`; not repeated here.
Test: screenshot the same spots day/evening/night before and after; draw-call count must not grow by more than a few. Success: persona visuals 8; no "what is that" comments about the yard.

### WP16. Touch and controller survey flow (P2, L)
Objective: the whole survey, desk and map flow works without a keyboard.
Design: on-screen contextual action button (replaces letter keys), long-press on the map to place stations, a planner with drag handles for spacing and heading, a big-button equipment drawer, controller menu navigation with D-pad, and the same objective line. Test: UAT in a touch emulation and on a real tablet and gamepad; success: a first survey completed on a tablet by a naive tester.

---

## 4. Phased release plan

### Release 1: "Clear and credible" (about 6-8 weeks)
Packages: WP1, WP2, the pricing quick fixes of WP8, WP15 (exposure, prisms, highway), the 15-minute shift toggle, drone GPR removal, first half of WP3 (planner with spacing and overlay, gap warning), glossary.
Customer notices: a guided first job, a visible objective, a tidy screen, readable text, a planner with lines, prices that look right, no black rig.
Exit: persona clarity 7+, realism 5+, time to first paid contract under 12 min.

### Release 2: "Real business" (about 8-10 weeks)
Packages: WP4, WP6, WP7, WP8 full, WP9, WP10 (tax/VAT/permits/airspace basics), WP11, finish WP3 (altitude, tie lines).
Customer notices: stop-and-measure for electrical and seismic, base station and drift, tasks at desks, P&L view, different clients, deadlines, reputation, tenders, negative results paid, excavation costs and assay.
Exit: persona realism 7, business depth 7+, fun not lower than 7.

### Release 3: "Professional depth" (about 10-12 weeks)
Packages: WP5, WP12, WP13, WP14, WP16, remaining WP15, SHMS expansion, staff personalities.
Customer notices: desktop study, geology map, report templates and GIS export, weather, staff and equipment, a full touch flow, depth-method display.
Exit: persona realism 8, business depth 8, clarity 8, visuals 8.

Order of work that avoids rework:
1. Mode switch (Arcade/Realistic) and a settings store first, since many later features read it.
2. Objective engine and message tray before any new feature, so new features register their prompts correctly.
3. Planner data model (lines, line-km, gaps) before pricing and before crew time, because both consume line-km.
4. Instrument parameters (depth, stations) before the pipeline tasks, because tasks read them.
5. Base station and corrections before the QC desk checks, so checks have something to check.
6. Finance costs before clients/reputation; clients before compliance; compliance before staff.
7. Save-file migration in each step (old contract and work-order records upgrade, never break).
8. Do visuals continuously in small changes; follow `suggestions.md` for assets.

---

## 5. Quick wins (each under a day) and the "do not do" list

Quick wins:
1. Hide submarine and diving keys unless within 40 m of water or in scuba/sub.
2. Controls panel collapsed by default; "H" opens it.
3. One message tray, 3 visible, dedupe.
4. Rename jargon with tooltips and a glossary (TMI map, radiometric map, chargeability map, Bouguer gravity map); keep CAT/PRJ names only as sub-labels.
5. Show survey parameters before and during a survey (instrument, mount, footprint, speed, depth, battery).
6. Remove drone GPR (set `noDrone`) or add a visible "experimental" flag; same for plane and rover gravity.
7. Price tweaks: mobilisation 1,800 up to 4,500 base; mount factors for airborne mag below 1; show line-km (even if estimated) next to the quote.
8. Night exposure floor and work lights at the rig and yard.
9. Label or replace the blue prisms.
10. Narrow the airbase highway to two lanes.
11. Sentence case for all body text; opaque panel option.
12. The 15-minute shift: add a setting ("Moving ground: off in Realistic mode").
13. Rename "AI Engineer" to "Interpretation assistant" and slow it to 20-30 s with an evidence list.
14. Add the "next step" line to every notice ("Take the USB to Data Processing").
15. Show "paid / owed" in the HUD cash line so the unpaid-bill block is never a surprise.

Do not do:
- Do not make every step mandatory in Arcade mode; auto steps must exist.
- Do not add long waits without a fast-forward; cap any single wait at 90 s of real time.
- Do not build spreadsheet-heavy chores (daily timesheets, manual VAT returns) outside Realistic mode.
- Do not make ore visible or add glowing markers to ease the new player; use the objective line and the desktop geology map.
- Do not fully simulate physics (forward modelling, real inversion); use plausible response curves.
- Do not add more panels; each new feature must live in the Jobs board, Finance panel, Desk task, or Compliance desk.
- Do not punish the player into a dead end (always allow a loan or a small job to recover cash).
- Do not mix art styles when fixing the yard (follow `suggestions.md`).

Recommended switch: "Mode" chosen at first start and changeable at the front desk.
- Arcade (default for new players): moving ground every 15 minutes ON; corrections auto-applied; processing "Run all"; flat compliance (auto-pay tax monthly); compressed waits; costs halved; weather advisory only.
- Realistic: static ground; base station, drift and gravity loops required; manual processing order; QC flags; full cost model, tax, permits, airspace; weather holds; staff fatigue and calibration; field days compressed but not skippable without a cost.
- Per-feature overrides in settings (e.g. realistic money with arcade processing). Records are shown with a mode badge so reviews are compared fairly.

---

## 6. How to validate with customers

Feedback loop (each release):
1. Recruit 5 newcomers (no game knowledge), 3 civil/geoscience students, and 2 early-career surveyors; a 45-minute moderated session, thinking aloud, no hints unless stuck for 3 minutes.
2. Playtest script: (a) start fresh, no instructions; (b) complete the first job; (c) take a second job and make it profitable; (d) deliberately skip a line and see what happens; (e) read the invoice and say what you earned; (f) play with the Mode switch both ways.
3. Five questions after the session: What did you think you were supposed to do next, at three random moments? Which screen was confusing? What felt realistic, what felt silly? Did you feel the money mattered? Would you play another hour, and why?
4. Metrics logged (local, opt-in, anonymised events): time to first survey started, time to first survey finished, time to first paid contract, number of help-panel opens, notice dismissals within 1 s (signal of clutter), planner use (spacing changed yes/no), gaps at submission, jobs with loss, mode chosen, quit points (last event before the session ends), bill-block events.
5. Targets: median first survey under 4 min; first paid contract under 12 min; 70% start a second job; quit-point concentration below 20% at any single step.
6. Rerun the persona review (the civil-engineer reviewer, same rubric: realism, fun, clarity, visuals, business depth) after each release against the same feature list; record the scores in a table in this file; a release ships only if no score drops and the target score for that release is met.
7. Regression screenshots (day/evening/night, 1280x720, phone width) in UAT each release.

---

## 7. Open questions for the product owner

1. Is the audience primarily learners (favour Realistic mode as the default) or casual players (Arcade default)?
2. Should we keep the invented names (CAT, PRJ, RJD, AORVIS) as brand, or replace with plain role names?
3. Is the 15-minute shift a core mechanic you want kept in Arcade, or may it become an optional "Dynamic ground" toggle?
4. What currency and locale should money, units and datum use (USD, INR, metric only)? The NPCs and cities suggest India.
5. Do we accept the removal of rover/plane gravity, or keep it as an explicit "experimental" mount?
6. How long should a full contract take in real minutes (suggested 8-12 minutes for Arcade, 20-30 for Realistic)?
7. Do we want multi-day play and save slots (needed for weekly finance, calibration, staff fatigue)?
8. May we add opt-in analytics and a feedback button, and where may the data go?
9. Should real tax rates (India GST/corporate tax) be used, or generic rates with a disclaimer?
10. Who will review the geophysics content (an external geophysicist) and what is the budget for that review before Release 2?
