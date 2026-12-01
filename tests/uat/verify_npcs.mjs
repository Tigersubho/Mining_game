// RAVI and the dredge-boat captain, close up from a standable spot. node tests/uat/verify_npcs.mjs <out dir>
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const OUT = process.argv[2];
const server = await startServer(3152), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 760 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
await ev(() => { const g = window.__game; for (let t = 0; t < 8; t += 0.05) g.simulate(0.05); }); await pause(2500);
for (const [who, dist] of [['operator', 4.5], ['captain', 5.5]]) {
  const ok = await ev(({ who, dist }) => {
    const g = window.__game, n = g.ats.people[who]; if (!n) return null;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, dx = Math.sin(a), dz = Math.cos(a);
      g.go(n.x + dx * dist, n.z + dz * dist, -dx, -dz, n.y + 0.3); for (let i = 0; i < 20; i++) g.simulate(0.05);
      if (!g.player.swimming && Math.abs(g.player.pos.y - n.y) < 1.2 && Math.hypot(g.player.pos.x - (n.x + dx * dist), g.player.pos.z - (n.z + dz * dist)) < 1) { g.player.camDist = 3; g.player.pitch = 0.12; for (let i = 0; i < 20; i++) g.simulate(0.05); return { a, x: n.x, z: n.z }; }
    }
    return false;
  }, { who, dist });
  console.log(who, JSON.stringify(ok)); await pause(900); await page.screenshot({ path: `${OUT}/npc-${who}.png` });
}
console.log('errors', errors.filter((e) => !/favicon|WebGL|GPU stall/i.test(e)).slice(0, 4).join(' | '));
await browser.close(); server.stop();
