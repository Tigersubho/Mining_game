// Fetches the 'hero' player skin to public/models/hero.glb: "Casual Character" (a rigged, animated low-poly man: 5.8k triangles, 24 clips) by Quaternius, CC0 1.0,
// via Poly Pizza https://poly.pizza/m/kZ3DmIoGip. Kept as downloaded (skeleton, clips, separate legs / feet / body / head meshes): src/engine/player/riggedCharacter.js
// merges the meshes, recolours the clothes per outfit and drives the clips. Usage: node scripts/assets/make_hero.mjs
import fs from 'node:fs'; import path from 'node:path';
import { ROOT, fetchCached } from './_vc.mjs';
const f = fetchCached('hero_casual2.glb', 'https://static.poly.pizza/90a9e2d4-053f-42f1-99a2-8f5e1180ea7f.glb'); if (!f) throw new Error('hero source missing');
const out = path.join(ROOT, 'public/models/hero.glb'); fs.copyFileSync(f, out); console.log('hero.glb', fs.statSync(out).size, 'bytes');
