import { it } from 'vitest';
import { bridgeDeckY } from '../../../src/engine/world/layout.js';
import { waterLevelAt } from '../../../src/engine/world/terrain.js';
import { floats, sailRoute, BOAT_DOCK, standPoint } from '../../../src/engine/survey/boatExcavator.js';
it('m', () => {
  const worst = new Map(); let ok = 0, tot = 0;
  for (let x = -1000; x <= 1000; x += 40) for (let z = -1000; z <= 1000; z += 40) {
    if (!floats(x, z)) continue; tot++;
    const r = sailRoute([BOAT_DOCK.x, BOAT_DOCK.z], [x, z]); if (!r) continue; ok++;
    for (let i = 1; i < r.length; i++) { const L = Math.hypot(r[i][0]-r[i-1][0], r[i][1]-r[i-1][1]); for (let s = 0; s <= L; s += 1) for (const o of [-2.5,0,2.5]) {
      const a = s / L, px = r[i-1][0] + (r[i][0]-r[i-1][0])*a, pz = r[i-1][1] + (r[i][1]-r[i-1][1])*a, dx=(r[i][1]-r[i-1][1])/L, dz=-(r[i][0]-r[i-1][0])/L;
      const d = bridgeDeckY(px+dx*o, pz+dz*o); if (d == null) continue; const c = d - waterLevelAt(px, pz);
      const k = `${Math.round(px/10)*10},${Math.round(pz/10)*10}`; if (!(worst.get(k) <= c)) worst.set(k, c); } }
  }
  console.log('reach', ok, tot, [...worst].sort((a,b)=>a[1]-b[1]).slice(0,15).map(([k,c])=>k+' '+c.toFixed(2)).join('\n'));
}, 120000);
