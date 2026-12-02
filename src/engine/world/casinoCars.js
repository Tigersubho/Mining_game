// Luxury display cars (props, not drivable) for the casino forecourt, the porte-cochere drop-off and the car park.
// planCasinoCars(seed) is pure (tests); buildCasinoCars(ctx) loads each GLB once and draws it as one InstancedMesh per model, level and material.
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeByMaterial } from './assets.js';
import manifest from '../../../public/models/luxury/manifest.json';
import { PARKING, VALET, PORTAL, FLOOR, local, world, floorY } from './casinoLayout.js';

export const CARS = Object.fromEntries(manifest.map((m) => [m.id, m]));
export const FORECOURT_SLOT = { w: 6, d: 12 };           // forecourt slots are 6 m apart in x, rows 17 m apart in z
const FREE_LOTS = 8;
// the limo waits at the end of the drop-off lane, clear of the three front doors (x -14..14) and the canopy columns (x = -24)
export const LIMO_SPOT = { x: VALET.dropOff.x - 19, z: VALET.dropOff.z, h: VALET.dropOff.h };
const LOT_SEEN = 150;   // lot cars are drawn only from below the deck and this close to the casino

const fits = (id, w, d) => CARS[id].widthM <= w && CARS[id].lengthM <= d;
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

const SHOW = ['lambo_1', 'ferrari_1', 'convertible_1', 'ferrari_2', 'lambo_2', 'convertible_2'];
const LOT_MIX = ['suv', 'sedan', 'convertible_2', 'suv', 'lambo_1', 'ferrari_1', 'sedan', 'lambo_2', 'ferrari_2', 'suv'];   // convertible_1 (5.3 m) does not fit a 5.2 m bay

/** pure: which model in which slot. Local-frame {slotId, model, lx, lz, h, level}; the limo waits at the side of the drop-off lane under the canopy. */
export function planCasinoCars(seed = 7) {
  const rnd = rng(seed), plan = [];
  PARKING.forecourtSlots.forEach((s, i) => plan.push({ slotId: s.id, model: SHOW[(i + (i >= 6 ? 3 : 0)) % SHOW.length], lx: s.x, lz: s.z, h: s.h, level: s.level }));
  const d = LIMO_SPOT;
  plan.push({ slotId: 'dropoff', model: 'limo', lx: d.x, lz: d.z, h: d.h, level: 'ground' });
  const { x: px, z: pz } = PORTAL, dist = (s) => Math.hypot(s.x - px, s.z - pz);
  const freeLotSlots = [...PARKING.lotSlots].sort((a, b) => dist(a) - dist(b)).slice(0, FREE_LOTS).map((s) => s.id);
  let n = 0;
  PARKING.lotSlots.forEach((s, i) => {
    if (freeLotSlots.includes(s.id) || rnd() > 0.65) return;
    plan.push({ slotId: s.id, model: LOT_MIX[(n++ + i) % LOT_MIX.length], lx: s.x, lz: s.z, h: s.h, level: s.level });
  });
  return { plan, freeLotSlots };
}

/** one mesh per material, keeping COLOR_0. The GLBs are already in metres, nose +Z, origin on the ground centre, so no re-fitting. */
export function prepareCar(root) {
  return mergeByMaterial(root);
}

/** the car park's cars can only be seen from road / car park level: from the deck up they are under the slab */
export function lotCarsVisible(p) {
  const l = local(p.x, p.z);
  return p.y < FLOOR.ground - 0.5 && Math.hypot(l.x, l.z) < LOT_SEEN;
}

/** the plan's cars from loaded `models` ({ id: prepareCar() group }): colliders + instanced meshes. The car park's are in `lot`. */
export function placeCars(col, plan, models) {
  const group = new Group(), lot = new Group(), placed = [], batches = new Map();
  group.name = 'casino-cars'; lot.name = 'casino-cars-lot'; group.add(lot);
  const q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  for (const p of plan) {
    if (!models[p.model]) continue;
    const w = world({ x: p.lx, z: p.lz, h: p.h }), y = floorY(p.level), c = CARS[p.model], key = `${p.model}|${p.level}`;
    if (!batches.has(key)) batches.set(key, { model: p.model, level: p.level, at: [] });
    batches.get(key).at.push(new Matrix4().compose(new Vector3(w.x, y, w.z), q.setFromAxisAngle(up, w.h), one));
    col.addBox(w.x, w.z, c.widthM / 2, c.lengthM / 2, -w.h, y - 0.2, y + c.heightM);   // same convention as placeGLB
    placed.push({ slotId: p.slotId, model: p.model, x: w.x, y, z: w.z, h: w.h });
  }
  for (const b of batches.values()) for (const m of models[b.model].children) {
    const im = new InstancedMesh(m.geometry, m.material, b.at.length);
    b.at.forEach((mat, i) => im.setMatrixAt(i, mat));
    im.castShadow = im.receiveShadow = true; im.computeBoundingBox(); im.computeBoundingSphere();
    (b.level === 'park' ? lot : group).add(im);
  }
  return { placed, group, lot };
}

export async function buildCasinoCars(ctx, seed = 7) {
  const { plan, freeLotSlots } = planCasinoCars(seed), models = {}, loader = new GLTFLoader();
  for (const id of new Set(plan.map((p) => p.model))) {
    try { models[id] = prepareCar((await loader.loadAsync(`/models/luxury/${CARS[id].file}`)).scene); }
    catch (e) { console.warn('casino car failed', id, e); }
  }
  const cars = placeCars(ctx.col, plan, models);
  ctx.scene.add(cars.group);
  return { ...cars, freeLotSlots };
}
