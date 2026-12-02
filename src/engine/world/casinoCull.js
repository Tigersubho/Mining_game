import * as THREE from 'three';
import { BUILDING, PODIUM, FLOOR, DOORS, local } from './casinoLayout.js';

// Frustum culling does not know about walls: from inside the closed casino, City 2 behind them was still drawn (~2400 extra draw calls).
const KEEP = 20;        // metres round the podium that stay drawn (what a doorway shows close up)
const DOOR_R = 6;       // this close to an outside door you really can see out: nothing is hidden
const SMALL = 20;       // assumed radius of a placed object (a person, a vehicle, a sign)
const OUTSIDE = DOORS.filter((d) => /^(front|restaurant$|exit|portal)/.test(d.id));
const _box = new THREE.Box3();

/** is this world point inside the casino's walls (building floors or covered car park) and away from every outside door? */
export function enclosed(p) {
  const l = local(p.x, p.z), park = p.y < FLOOR.ground - 0.5;
  const r = park ? PODIUM : BUILDING;
  if (l.x <= r.x0 || l.x >= r.x1 || l.z <= r.z0 || l.z >= r.z1 || p.y < FLOOR.park - 1 || p.y > FLOOR.roof) return false;
  return !OUTSIDE.some((d) => (d.level === 'park') === park && Math.hypot(d.x - l.x, d.z - l.z) < (d.id === 'portal' ? d.w : DOOR_R));
}

/** metres (in plan) from a world box to the podium rectangle */
function gap(x0, x1, z0, z1) {
  const a = local(x0, z0), b = local(x1, z1);
  const dx = Math.max(0, PODIUM.x0 - Math.max(a.x, b.x), Math.min(a.x, b.x) - PODIUM.x1);
  const dz = Math.max(0, PODIUM.z0 - Math.max(a.z, b.z), Math.min(a.z, b.z) - PODIUM.z1);
  return Math.hypot(dx, dz);
}

const hasLight = (o) => o.userData.hasLight ?? (o.userData.hasLight = !!o.isLight || o.children.some(hasLight));

/**
 * Switch off everything that lies wholly far from the casino; the objects switched off are pushed to `out` (to put back after the render).
 * Never touched: `keep`, lights (a change of light count recompiles every shader) and things marked frustumCulled = false (sky, particles).
 */
export function hideFar(scene, keep = new Set(), out = []) {
  const hide = (o) => { if (!hasLight(o)) { o.visible = false; out.push(o); } };
  const visit = (o) => {
    if (!o.visible || o.isLight || keep.has(o)) return;
    if (o.isMesh || o.isPoints || o.isLine) {
      if (!o.frustumCulled) return;
      const src = o.isInstancedMesh ? o : o.geometry;
      if (!src.boundingBox) src.computeBoundingBox();
      if (src.boundingBox.isEmpty()) return;
      _box.copy(src.boundingBox).applyMatrix4(o.matrixWorld);
      if (gap(_box.min.x, _box.max.x, _box.min.z, _box.max.z) > KEEP) hide(o);
      return;
    }
    const { x, z } = o.position;
    if (x === 0 && z === 0) o.children.forEach(visit);                // a container (chunk group, prop group): judge its parts
    else if (gap(x - SMALL, x + SMALL, z - SMALL, z + SMALL) > KEEP) hide(o);
  };
  scene.children.forEach(visit);
  return out;
}

/** wraps one render: culls only while both the player and the camera are enclosed */
export function createCasinoCull(scene, keep) {
  const hidden = [];
  return {
    before(player, camera) { if (enclosed(player) && enclosed(camera)) hideFar(scene, keep, hidden); },
    after() { for (const o of hidden) o.visible = true; hidden.length = 0; },
  };
}
