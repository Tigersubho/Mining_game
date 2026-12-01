import { useSyncExternalStore } from 'react';
import { addNotice, noticeId } from './noticeTray';

/** Tiny external store: the engine writes, React reads. No dependencies. */
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      if (Object.keys(p).every((k) => Object.is(state[k], p[k]))) return;
      state = { ...state, ...p };
      subs.forEach((f) => f());
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}

export const initialState = {
  phase: 'boot', // boot | ready | playing | paused
  progress: 0,
  bootLabel: 'Initialising',
  error: null,
  touch: false,
  locked: false,
  // live readouts
  region: '',
  heading: 0,
  x: 0, z: 0, elev: 0, speed: 0,
  state: 'ON FOOT', // ON FOOT | SPRINTING | AIRBORNE | WADING | SWIMMING
  equipped: false, scuba: false,
  drive: null, // {name, speed, top, boostTop, boost, boosting} while at the wheel of a car
  dive: null, // water gauges: {mode:'breath'|'scuba', depth, atm, air, tank, ...} or null
  hint: '',
  npcLabel: null,
  talk: null,
  ats: null,
  sit: null,
  outfit: 'miner', skin: 'classic',
  perf: null,   // frame-time readout (address ending ?perf)
  clock: null, photo: false,   // the HUD clock { phase, icon, time, mode } and PHOTO MODE (F7)
  map: 1, transition: false, fade: 0, fadeText: '',   // which map the player is in; the fade-to-black of a trip through the tunnel
  // sampling
  ore: 0, oreTotal: 0, samples: {},
  notices: [],
  // ui
  mapOpen: false, helpOpen: false, controlsOpen: false,
  // geophysical survey
  survey: null, // snapshot pushed by engine/survey/survey.js
  shms: null, aorvis: null,
  tool: 'pick', findingsOpen: false, surveyMenu: false, surveyMap: false,
  lamp: { on: false, battery: 100 }, spread: null, // headlamp, roaming-mineral clock
  settings: { sensitivity: 1, quality: 'high', invertY: false, tod: 'day', audio: { master: 0.8, music: 0.5, ambience: 0.8, effects: 0.8 } },
};

export const store = createStore(initialState);

let nid = 1;
/** notify(store, text, kind, { next }): `next` is an optional second, smaller 'next step' line. Repeats are merged (the timer restarts); the tray shows at most 3. */
export function notify(s, text, kind = 'info', opts = {}) {
  const fresh = nid++;
  const id = noticeId(s.get().notices, text, kind, fresh);
  s.set((st) => ({ notices: addNotice(st.notices, { id: fresh, text, kind, next: opts?.next }) }));
  return id;
}
export function dismiss(s, id) { s.set((st) => ({ notices: st.notices.filter((n) => n.id !== id) })); }

export function useGame(key) {
  return useSyncExternalStore(store.subscribe, () => store.get()[key], () => initialState[key]);
}

