import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';

const out = 'tests/uat/out/shms-control-room-location.png';
fs.mkdirSync('tests/uat/out', { recursive: true });
const server = await startServer(3131), browser = await launch();
try {
  const page = await openGame(browser, server.url);
  await waitReady(page); await enter(page); await installHelpers(page);
  await page.evaluate(() => {
    const g = window.__game, r = g.shms.room;
    g.go(r.x, r.z - 15, 0, 1);
    const c = g.camera; c.position.set(r.x + 18, r.y + 12, r.z - 22); c.lookAt(r.x, r.y + 2, r.z); c.updateMatrixWorld();
    for (let i = 0; i < 30; i++) g.simulate(1 / 60);
  });
  await page.screenshot({ path: out });
} finally { await browser.close(); server.stop(); }
