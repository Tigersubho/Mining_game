// Valet: hand over your own car (fade, it moves to a free bay downstairs), ask for it back (fade, it appears under the canopy).
// You may also walk down and take it with K: the valet then forgets it. Cars in the other bays are props.
import { VALET, FLOOR, PARKING, world } from '../../world/casinoLayout.js';
import { planCasinoCars } from '../../world/casinoCars.js';

export const VALET_KEY = 'mining-haven:valet';
export const VALET_FEE = 20, REACH = 40, FADE_S = 1.4;
const isCar = (v) => !!v.personal && !v.spec.boat && !v.spec.flies && !/bike|cycle/i.test(v.kind);
// beside the limo prop that stands on VALET.dropOff
export const PICKUP = { x: VALET.dropOff.x + 19, z: VALET.dropOff.z + 4, h: VALET.dropOff.h, level: 'ground' };

const defaultStorage = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function createValet({ purse, player, fleet, store, storage = defaultStorage(), publish = () => {} }) {
  const bays = planCasinoCars().freeLotSlots.map((id) => PARKING.lotSlots.find((s) => s.id === id));
  const bay = (id) => bays.find((b) => b.id === id);
  let saved = null;
  try { const d = JSON.parse(storage?.getItem(VALET_KEY)); if (d?.v === 1 && typeof d.kind === 'string' && bay(d.slotId)) saved = d; } catch { /* corrupt or blocked */ }
  let car = null, job = null, line = 'Good evening. Shall I park your car?', key = '';
  const save = () => { try { if (saved) storage?.setItem(VALET_KEY, JSON.stringify(saved)); else storage?.removeItem(VALET_KEY); } catch { /* private window / quota */ } };
  const mine = () => fleet.vehicles.find((v) => v.personal);
  const nearby = () => {
    const v = mine(), d = world(VALET.dropOff);
    return v && isCar(v) && v.mode !== 'driven' && Math.abs(v.y - FLOOR.ground) < 4 && Math.hypot(v.x - d.x, v.z - d.z) < REACH ? v : null;
  };
  const view = () => ({ state: job ? job.type : saved ? 'stored' : 'idle', car: (car ?? nearby())?.spec.name ?? null, ready: !saved && !job && !!nearby(), slot: saved?.slotId ?? null, line });
  const emit = () => { const v = view(), k = JSON.stringify(v); if (k !== key) { key = k; publish(v); } };
  const move = (v, a) => {
    const w = world(a);
    Object.assign(v, { x: w.x, z: w.z, y: FLOOR[a.level], h: w.h, speed: 0, pitch: 0, roll: 0, mode: 'parked' });
    v.mesh.position.set(v.x, v.y, v.z); v.mesh.rotation.set(0, v.h, 0);
  };
  const forget = (text) => { saved = car = null; save(); line = text; };
  const spawn = (kind, a) => { const v = fleet.spawnPersonal(kind, player.pos.x, player.pos.z, 0); if (v) move(v, a); return v; };
  const startJob = (type, text) => { job = { type, t: 0, moved: false }; line = text; store.set({ transition: true, fade: 1, fadeText: text }); };

  const api = {
    view,
    handOver() {
      if (job || saved) return false;
      const v = nearby();
      if (!v) { line = 'Bring your car up to the entrance first.'; emit(); return false; }
      if (!purse.bet(VALET_FEE)) { line = `The valet fee is ${VALET_FEE} chips.`; emit(); return false; }
      saved = { v: 1, kind: v.kind, slotId: bays[0].id }; car = v; save();
      startJob('parking', 'PARKING YOUR CAR'); emit(); return true;
    },
    bringBack() {
      if (job || !saved) return false;
      if (!car && !(car = spawn(saved.kind, bay(saved.slotId)))) { line = 'Leave the vehicle you are using first.'; emit(); return false; }
      startJob('returning', 'BRINGING YOUR CAR'); emit(); return true;
    },
    update(dt) {
      if (saved && !job) {
        if (car) {
          if (!fleet.vehicles.includes(car)) forget('You took out another vehicle; the valet ticket is closed.');
          else if (car.mode === 'driven') forget('You collected your car yourself.');
        } else {
          // after a reload: put the car back in its bay once the player is at the casino (car models are loaded by then)
          const d = world(VALET.dropOff);
          if (mine()) forget('Your valet ticket is closed.');
          else if (Math.hypot(player.pos.x - d.x, player.pos.z - d.z) < 150) car = spawn(saved.kind, bay(saved.slotId));
        }
      }
      if (job) {
        job.t += dt;
        if (!job.moved && job.t >= FADE_S / 2) {
          job.moved = true;
          if (!fleet.vehicles.includes(car) || car.mode === 'driven') forget('The car has gone.');
          else if (job.type === 'parking') { move(car, bay(saved.slotId)); line = 'Parked downstairs. Ask me when you want it back.'; }
          else { move(car, PICKUP); forget('Your car is under the canopy. Press K to drive.'); }
        }
        if (job.t >= FADE_S) { job = null; store.set({ transition: false, fade: 0, fadeText: '' }); }
      }
      emit();
    },
  };
  return api;
}
