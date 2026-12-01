import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const ROOT = 'd:/GOBT/Portfolio_Mining', OUT = process.argv[2];
const html = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module">
import * as THREE from 'three'; import { loadJcb, poseJcb } from '/src/engine/survey/jcbModel.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(900, 700); document.body.appendChild(r.domElement);
const sc = new THREE.Scene(); sc.background = new THREE.Color(0xbcd0e0); sc.add(new THREE.HemisphereLight(0xffffff, 0x886644, 2.2)); const d = new THREE.DirectionalLight(0xffffff, 2); d.position.set(5, 10, 6); sc.add(d);
const grid = new THREE.GridHelper(20, 20); sc.add(grid);
const h = await loadJcb(); window.h = h; sc.add(h); import { rigOfJcb } from "/src/engine/survey/jcbModel.js"; const rig = rigOfJcb(h.clone(true)) ? null : null; window.rig = rig;
const cam = new THREE.PerspectiveCamera(40, 900 / 700, 0.1, 100);
window.shot = (ang, el, dist, pose) => { poseJcb(rig, pose); cam.position.set(Math.sin(ang) * Math.cos(el) * dist, 1.5 + Math.sin(el) * dist, Math.cos(ang) * Math.cos(el) * dist); cam.lookAt(0, 1.4, -1); r.render(sc, cam); };
window.info = { reach: h.userData.reach, size: h.userData.size.toArray(), wheels: rig.wheels.map((w) => [w.front, +w.radius.toFixed(2), w.steer.position.toArray().map((v) => +v.toFixed(2))]) }; window.ready = true;
</script>`;
const types = { '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, s) => { const p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') { s.setHeader('content-type', 'text/html'); return s.end(html); } const f = p.startsWith('/three/') ? path.join(ROOT, 'node_modules', p) : p.startsWith('/src/') ? path.join(ROOT, p) : path.join(ROOT, 'public', p); if (!existsSync(f)) { s.statusCode = 404; return s.end(); } s.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream'); s.end(readFileSync(f)); }).listen(3199);
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
await p.goto('http://localhost:3199/'); await p.waitForFunction('window.ready', { timeout: 90000 });
console.log(JSON.stringify(await p.evaluate(() => window.info)));
const poses = JSON.parse(process.argv[3] ?? '[["rest",{}]]');
for (const [n, pose] of poses) for (const [vn, a, e, dist] of [['side', Math.PI / 2, 0.12, 12], ['rear', Math.PI, 0.3, 11]]) { await p.evaluate((a, e, dist, pose) => window.shot(a, e, dist, pose), a, e, dist, pose); await p.screenshot({ path: `${OUT}/jcb-${n}-${vn}.png` }); }
await b.close(); srv.close();
