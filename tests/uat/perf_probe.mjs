// Performance probe: frame cost, simulation cost, draw calls and triangles at fixed spots, by day and by night.
//   node tests/uat/perf_probe.mjs <outdir> [label]      (writes <outdir>/perf-<label>.json and a screenshot per spot, for before/after comparisons)
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
import { writeFileSync } from 'node:fs';
const OUT = process.argv[2] ?? '.', LABEL = process.argv[3] ?? 'run';
const server = await startServer(3191), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
try { await waitReady(page, 90000); } catch { console.log('NOT READY', errors.slice(0, 4).join(' | ').slice(0, 900)); process.exit(1); }
try { await enter(page); } catch { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); }
await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
await ev(() => { const g = window.__game; g.setRendering(false); g.ats.state_().clients.nextAt = 1e9; const s = document.createElement('style'); s.textContent = '.col.tl,.col.tr,.help,[class*="controls"]{display:none!important}'; document.head.appendChild(s); });
const spots = [
  ['city1', 0, 100, 0, 1, 10],
  ['guwahati', 630, -30, 0, 1, 14],
  ['jungle', -260, -150, 1, 0, 12],
  ['flyover', 632, -454, 0, -1, 30],
  ['cave', null],
];
const result = { label: LABEL, spots: {} };
for (const tod of ['day', 'night']) {
  await ev((m) => { const g = window.__game; g.store.set({ settings: { ...g.store.get().settings, tod: m } }); g.tod.snap(m); }, tod);
  for (const [name, x, z, dx, dz, y] of spots) {
    const r = await ev(({ name, x, z, dx, dz, y }) => {
      const g = window.__game, gl = g.renderer.getContext();
      if (name === 'cave') { const c = g.world.caves[0], M = c.segments[0]; g.player.teleport(M.x0 + 30, M.z0, Math.PI / 2, c.floorY + 2); g.player.facing = Math.PI / 2; }
      else { g.player.teleport(x, z, Math.atan2(dx, dz), y); g.face(dx, dz); g.player.pitch = 0.1; g.player.camDist = 6; }
      for (let i = 0; i < 40; i++) g.frameOnce(1 / 60);
      gl.finish();
      // the simulation alone
      let t0 = performance.now(); for (let i = 0; i < 60; i++) g.simulate(1 / 60); const sim = (performance.now() - t0) / 60;
      // whole frames (simulation + lighting + render), the GPU drained after each
      const times = []; for (let i = 0; i < 40; i++) { t0 = performance.now(); g.frameOnce(1 / 60); gl.finish(); times.push(performance.now() - t0); }
      times.sort((a, b) => a - b);
      const info = g.renderer.info;
      return { sim: +sim.toFixed(2), frame: +times[20].toFixed(2), p90: +times[36].toFixed(2), calls: info.render.calls, tris: info.render.triangles, programs: info.programs?.length ?? 0, textures: info.memory.textures, geometries: info.memory.geometries };
    }, { name, x, z, dx, dz, y });
    result.spots[`${name}-${tod}`] = r;
    await page.screenshot({ path: `${OUT}/perf-${LABEL}-${name}-${tod}.png` });
    console.log(`${name}-${tod}`, JSON.stringify(r));
  }
}
writeFileSync(`${OUT}/perf-${LABEL}.json`, JSON.stringify(result, null, 1));
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
