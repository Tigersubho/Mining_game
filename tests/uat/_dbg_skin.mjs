import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = await startServer(3149), browser = await launch();
const page = await openGame(browser, server.url, {});
await waitReady(page); await enter(page); await installHelpers(page);
console.log(JSON.stringify(await page.evaluate(async () => {
  const g = window.__game; await g.player.setSkin('surveyor'); for (let i = 0; i < 30; i++) g.simulate(1 / 30);
  const c = g.player.char, q = (n) => c.model.getObjectByName(n).quaternion.toArray().map((x) => +x.toFixed(3));
  return { w: c.w, acts: Object.fromEntries(Object.entries(c.act).map(([k, a]) => [k, [a.getEffectiveWeight(), a.time, a.isRunning()]])), ra: q('RightArm'), rs: q('RightShoulder'), hips: q('Hips'), rest: c.rest.slice(0, 3).map(([b, r]) => [b.name, r.toArray()]), tracks: c.act.idle.getClip().tracks.slice(0, 3).map((t) => t.name), v: c.v };
})));
await browser.close(); server.stop();
