import { startServer, launch, openGame, waitReady, installHelpers, enter } from './lib.mjs';
const server = { url: 'http://localhost:3160/', stop() {} }, browser = await launch(), errors = [];
const page = await openGame(browser, server.url, { viewport: { width: 1280, height: 760 }, errors });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('console', m.type(), m.text().slice(0, 300)); });
page.on('error', (e) => console.log('PAGE CRASH', e.message));
await waitReady(page); await enter(page); await installHelpers(page);
const r = await page.evaluate((process_env_sensor) => { const g = window.__game; try { return String(g.survey.deploy(process_env_sensor, 'drone')); } catch (e) { return 'THROW ' + e.stack.slice(0, 600); } }, process.argv[2] ?? 'mag');
console.log('deploy ->', r);
console.log('enter ->', await page.evaluate(() => { try { const g = window.__game; return String(g.player.enterDrone()); } catch (e) { return 'THROW ' + e.stack.slice(0, 800); } }));
await page.evaluate(() => { const g = window.__game; g.input.keyDown('KeyW'); });
for (let i = 0; i < 6; i++) { const t = await page.evaluate(() => { try { const g = window.__game; for (let k = 0; k < 40; k++) g.simulate(1 / 20); return 'ok ' + g.survey.mode + ' ' + (g.survey.drone?.state ?? ''); } catch (e) { return 'THROW ' + e.stack.slice(0, 600); } }).catch((e) => 'EVAL FAIL ' + e.message); console.log(i, t); await new Promise((r) => setTimeout(r, 700)); }
console.log('errors', errors.slice(0, 5).join(' | ')); await browser.close(); server.stop();
