// Prints bbox and per-material triangle counts / bbox of a GLB (dev helper): node scripts/assets/_glbstat.mjs file.glb
import fs from 'node:fs'; import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
globalThis.self ??= globalThis;
const b = fs.readFileSync(process.argv[2]);
const g = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
g.scene.updateMatrixWorld(true); const all = new THREE.Box3(), per = new Map();
g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); all.union(geo.boundingBox); const m = [].concat(o.material)[0]; const k = m.name + '#' + m.color.getHexString(); const e = per.get(k) ?? { tris: 0, box: new THREE.Box3() }; e.tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3; e.box.union(geo.boundingBox); per.set(k, e); });
const f = (v) => v.toArray().map((x) => +x.toFixed(2)).join(',');
console.log('bbox', f(all.min), '->', f(all.max), 'size', f(all.getSize(new THREE.Vector3())));
for (const [k, e] of per) console.log(k.padEnd(28), String(e.tris).padStart(5), f(e.box.min), '->', f(e.box.max));
