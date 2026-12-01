// Builds the village models in public/models/ for src/engine/world/vcModels.js (one vertex-coloured mesh `body` each, ground at y = 0, centred on x/z):
//  village_hut.glb  "Hut" (round thatched hut) by Jarlan Perez, CC-BY 4.0, https://poly.pizza/m/3OlnbRfwPLc  -> 3.8 m round, 4 m high
//  village_well.glb "Well" by Quaternius, CC0, https://poly.pizza/m/QlqncKYxXb                             -> a roofed stone well, 2.4 m high
// Usage: node scripts/assets/make_village_models.mjs   (sources are cached in scripts/assets/_cache, downloaded when missing)
import path from 'node:path';
import { ROOT, fetchCached, loadGlb, bake, writeGlb, tc } from './_vc.mjs';
const out = (n) => path.join(ROOT, 'public/models', n), r2 = (v) => v.toArray().map((x) => +x.toFixed(2));
const SRC = { hut: ['village_hut.glb', 'https://static.poly.pizza/85ae819f-dee0-4fbe-90e0-2edf64748fbb.glb'], well: ['village_well.glb', 'https://static.poly.pizza/0e044203-f62e-4dad-ad3e-c3cb6cb393ac.glb'] };
{
  const f = fetchCached(...SRC.hut); if (!f) throw new Error('hut source missing');
  const HUT = { mat13: 0x7a5a38, mat19: 0x8a6a45, mat18: 0xd2b46a, mat20: 0x5a3f28, mat8: 0x8a3a2a };
  const r = bake(await loadGlb(f), { scale: [2.84, 2.4, 2.84], map: (m) => (HUT[m.name] !== undefined ? { color: HUT[m.name] } : {}) });
  console.log('hut', r2(r.box.min), r2(r.box.max), tc(r.body), 'bytes', await writeGlb(out('village_hut.glb'), { body: r.body }));
}
{
  const f = fetchCached(...SRC.well); if (!f) throw new Error('well source missing');
  const r = bake(await loadGlb(f), { scale: [2, 2, 2] });
  console.log('well', r2(r.box.min), r2(r.box.max), tc(r.body), 'bytes', await writeGlb(out('village_well.glb'), { body: r.body }));
}
