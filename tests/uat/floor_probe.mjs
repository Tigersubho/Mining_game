// Probes the real collision floor of both offices: for every storey, a map of where a ray from head height finds the floor of THAT storey
// ('#'), a ramp/step ('/'), or a drop to a lower storey ('.' = a hole you could fall through).
//   node tests/uat/floor_probe.mjs
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3127), browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 800, height: 500 }, errors });
await waitReady(page); await enter(page); await installHelpers(page);
const maps = await page.evaluate(() => {
  const col = window.__game.world.physics.col, Y = 1.5, out = {};
  const probe = (name, x0, x1, z0, z1, levels) => {
    for (const [lv, fy] of levels) {
      const rows = [];
      for (let z = z1; z >= z0; z -= 1) { let r = ''; for (let x = x0; x <= x1; x += 1) { const s = col.surfaceY(x, z, Y + fy + 1.4); const d = s === null ? -99 : s - (Y + fy); r += d > 0.25 ? '^' : Math.abs(d) <= 0.25 ? '#' : d > -1.2 ? '/' : '.'; } rows.push(`${String(z).padStart(4)} ${r}`); }
      out[`${name} level ${lv} (x ${x0}..${x1}, rows = z)`] = rows.join('\n');
    }
  };
  probe('ATS', 77, 103, 155, 181, [[0, 0], [1, 4.8], [2, 9.6]]);
  probe('AORVIS', 41, 67, 155, 181, [[0, 0], [1, 5.6]]);
  return out;
});
for (const [k, v] of Object.entries(maps)) console.log(`\n== ${k}\n${v}`);
await browser.close(); server.stop();
