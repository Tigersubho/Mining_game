# Audio credits

No audio files are shipped and nothing is downloaded or copied from any game (including Minecraft). Every sound is synthesised at run time with the Web Audio API:
engines (src/engine/engineSound.js), helicopter / propeller / drone / boat hull (src/engine/audio/vehicleSound.js), footsteps and splashes (src/engine/audio/footsteps.js),
ambience and music (src/engine/audio.js). Licence: same as the project; no third-party attribution is required.

Round 2: real samples were looked for again (Kenney starter-kit repos on GitHub, CC0). They only hold one generic walking.ogg / land.ogg each, with no per-surface or splash clips, so none were used. Still no files shipped (0 bytes).

Measurements: scripts/audioMeasure.mjs renders every voice offline and writes tests/unit/audioMeasured.json (needs node-web-audio-api installed outside the repo: AUDIO_NWA=<path> node scripts/audioMeasure.mjs).
