// The station overbridges and the bridge registry by city.   node tests/uat/overbridge_shots.mjs <outdir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2] ?? '.';
const server = await startServer(3173), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 800 }, errors });
await waitReady(page); try { await enter(page); } catch (e) { console.log('ENTER FAILED', errors.slice(0, 3).join(' | ').slice(0, 500)); process.exit(1); } await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const sim = (sec) => ev((sec) => { const g = window.__game; for (let t = 0; t < sec; t += 0.05) g.simulate(0.05); }, sec);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('registry', JSON.stringify(await ev(() => { const r = window.__game.mayors.registry(), by = {}; for (const b of r) (by[b.city] ??= []).push(b.id + ':' + b.type); return by; })));
const br = await ev(() => window.__game.BRIDGES.filter((b) => b.ped || b.flyover).map((b) => ({ x: b.x, z: b.z, dx: b.dirx, dz: b.dirz, h: b.h, label: b.label })));
console.log(JSON.stringify(br));
let k = 0;
for (const b of br) {
  const far = b.label?.includes('FLYOVER') ? 55 : 22, ox = b.x - b.dz * far * 0 - b.dx * far + b.dz * 6, oz = b.z - b.dz * far - b.dx * 6;
  await ev(({ ox, oz, dx, dz }) => { const g = window.__game; g.player.teleport(ox, oz, Math.atan2(dx, dz), 40); g.face(dx, dz); g.player.pitch = 0.18; g.player.camDist = 9; }, { ox, oz, dx: b.dx, dz: b.dz });
  await sim(1.5); await pause(700); await page.screenshot({ path: `${OUT}/ob${k++}.png` });
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall|swiftshader|AudioContext/i.test(e)).slice(0, 3).join(' | '));
await browser.close(); server.stop();
