// Rocky's QA walkthrough helpers (read-only against the build in out/)
import fs from 'node:fs';
import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
export const OUT = 'out/casino_qa';
export async function boot(port) {
  const t0 = Date.now(), tm = (k) => console.log(k, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer(port), browser = await launch(), errors = [];
  const page = await openGame(browser, server.url, { viewport: { width: 1200, height: 750 }, errors });
  page.on('error', (e) => console.log('PAGE CRASH', e.message));
  tm('loaded'); await waitReady(page); tm('ready'); await enter(page); tm('entered'); await installHelpers(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.settle = (n = 40) => { for (let i = 0; i < n; i++) g.simulate(0.05); };
    g.where = () => { const p = g.player.pos, s = g.store.get(); return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), sit: s.sit?.text, npc: s.npcLabel, seated: !!g.player.seat, region: s.region }; };
    // walk toward a world point holding W, steering the camera; returns {ok, stuck, pos, minY, maxY}
    g.walkTo = (tx, tz, max = 20, run = false) => {
      let last = null, still = 0, minY = 1e9, maxY = -1e9, t = 0; g.input.keyDown('KeyW'); if (run) g.input.keyDown('ShiftLeft');
      let ok = false, stuck = false;
      for (; t < max * 60; t++) {
        const p = g.player.pos, dx = tx - p.x, dz = tz - p.z; if (Math.hypot(dx, dz) < 0.5) { ok = true; break; }
        g.face(dx, dz); g.simulate(1 / 60); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        if (t % 30 === 29) { if (last && Math.hypot(p.x - last[0], p.z - last[1]) < 0.08) still++; else still = 0; last = [p.x, p.z]; if (still >= 4) { stuck = true; break; } }
      }
      g.input.keyUp('KeyW'); g.input.keyUp('ShiftLeft'); g.simulate(1 / 60);
      return { target: [tx, tz], ok, stuck, sec: +(t / 60).toFixed(1), ...g.where(), minY: +minY.toFixed(2), maxY: +maxY.toFixed(2) };
    };
  });
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  /** in-game view with HUD (chase camera) */
  const shot = async (name) => { await ev(() => { const g = window.__game; for (let i = 0; i < 20; i++) g.frameOnce(1 / 30); }); await new Promise((r) => setTimeout(r, 400)); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
  /** free camera render (world coords) */
  const cam = async (name, c, l, fov = 62) => {
    const r = await ev(({ c, l, fov }) => {
      const g = window.__game, cm = g.camera, s = { p: cm.position.clone(), q: cm.quaternion.clone(), a: cm.aspect, f: cm.fov };
      cm.aspect = 1.6; cm.fov = fov; cm.updateProjectionMatrix(); cm.position.set(...c); cm.lookAt(...l); cm.updateMatrixWorld(true);
      g.renderer.info.autoReset = false; g.renderer.info.reset(); g.renderer.render(g.scene, cm); const url = g.renderer.domElement.toDataURL('image/png');
      const info = { calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles }; g.renderer.info.autoReset = true;
      cm.position.copy(s.p); cm.quaternion.copy(s.q); cm.aspect = s.a; cm.fov = s.f; cm.updateProjectionMatrix(); return { url, info };
    }, { c, l, fov });
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.url.split(',')[1], 'base64')); console.log('cam', name, JSON.stringify(r.info));
  };
  const done = async () => { console.log('errors', JSON.stringify([...new Set(errors.filter((e) => !/favicon|GPU stall/i.test(e)))].slice(0, 8))); await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]); try { browser.process()?.kill(); } catch { /* gone */ } server.stop(); process.exit(0); };
  const log = (k, v) => console.log(k, JSON.stringify(v));
  return { page, ev, shot, cam, done, log, errors };
}
