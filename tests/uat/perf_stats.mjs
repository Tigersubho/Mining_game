// Draw calls, triangles and CPU time per frame at a few places (software GL, so the numbers to read are the CALLS and the CPU ms, not the fps).   node tests/uat/perf_stats.mjs
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3195), browser = await launch(), errors = [];
const page = await openGame(browser, server.url + '?perf', { viewport: { width: 1280, height: 720 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const spots = { hub: [0, 8], city: [0, 140], 'city 2': [630, 10], jungle: [-110, -150], mine: [190, -120] };
for (const [name, [x, z]] of Object.entries(spots)) {
  await ev((x, z) => { const g = window.__game; g.go(x, z, 0, 1, 14); }, x, z);
  await new Promise((r) => setTimeout(r, 6000));
  console.log(name.padEnd(8), JSON.stringify(await ev(() => window.__game.store.get().perf)));
}
await browser.close(); server.stop();
