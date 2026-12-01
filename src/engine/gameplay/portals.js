import { buildMap2, ARRIVE2 } from '../world/map2.js';
import { EXP6 } from '../world/highways.js';
import { notify } from '../../ui/store.js';

/**
 * Travel between the two maps through the expressway tunnel. Each map has one tunnel; its far end is the PORTAL. Drive (or walk) to it and the screen fades to
 * black, the other map is loaded (Map 2 is built the first time, behind the black screen and a loading line), you appear in the other map's tunnel, in the
 * right-hand lane facing the way out, and the screen fades back in. The car you drive comes with you.
 *
 * The two maps are separate regions of one world (world/map2.js): `active` says which one the player is in, and the engine runs only that map's own life
 * (traffic, townspeople, the train, the mineral shift) - see `active` in engine/index.js.
 */
export const FADE_SECONDS = 0.9;
const ARRIVE_FROM_MOUTH = 10;      // arrive this far inside the tunnel, next to the mouth (the screen is not dark there)
const DARK_FROM = 14, DARK_TO = 14;  // the screen starts darkening this far from the mouth and is black this far before the sealed end

/** the state machine alone (no engine): idle -> out -> (loading ->) in -> idle. `step(dt)` returns what the caller has to do. */
export function newTransition() { return { state: 'idle', t: 0, dest: 1, fade: 0 }; }
export function stepTransition(T, dt, { needsLoad = false, loaded = true } = {}) {
  const out = { swap: false, load: false, done: false };
  if (T.state === 'out') { T.t += dt; T.fade = Math.min(1, T.t / FADE_SECONDS); if (T.fade >= 1) { if (needsLoad && !loaded) { T.state = 'loading'; out.load = true; } else { T.state = 'swap'; } } }
  if (T.state === 'swap') { out.swap = true; T.state = 'in'; T.t = 0; }
  else if (T.state === 'in') { T.t += dt; T.fade = Math.max(0, 1 - T.t / FADE_SECONDS); if (T.fade <= 0) { T.state = 'idle'; out.done = true; } }
  return out;
}

export function createPortals({ scene, world, player, fleet, store, keep = () => [] }) {
  const P = { active: 1, map2: null, T: newTransition(), loadingP: 0, loadLabel: '', loadPromise: null, error: null, shownFade: 0, shownText: '' };
  // ---- ONE MAP AT A TIME: the other map's objects are hidden (each one's own visibility is remembered and restored exactly). `keep()` lists what both maps share
  // (lights, the camera, the sky, clouds, stars, your own body, effects); the car you drive is shared too. Anything else in the scene belongs to Map 1,
  // unless Map 2 added it.
  const hidden = new Map(), homeOf = new Map(); let map2Set = null, scanT = 0;     // homeOf: things that belong to Map 2 although Map 1 owns them (the excavator while it works in the Highlands, its pits)
  const shared = () => { const s = new Set((typeof keep === 'function' ? keep() : keep).filter(Boolean)); if (player.car?.mesh) s.add(player.car.mesh); if (world.lamps?.group) s.add(world.lamps.group); /* (the shared lamp pool serves both maps: hiding it as 'Map 1' switched every Map 2 lamp light and glow sprite off) */ for (const o of scene.children) if (o.isLight || o.isCamera) s.add(o); return s; };
  function applyVisibility() {
    const sh = shared();
    for (const c of scene.children) {
      if (sh.has(c)) continue;
      const show = (homeOf.get(c) ?? (map2Set?.has(c) || c.position.x > 10000 ? 2 : 1)) === P.active;   // (anything standing out in Map 2's space belongs to Map 2: your own helicopter / car spawned there)
      if (show) { if (hidden.has(c)) { c.visible = hidden.get(c); hidden.delete(c); } }
      else if (!hidden.has(c)) { hidden.set(c, c.visible); c.visible = false; }
    }
    for (const c of [...hidden.keys()]) if (!c.parent) hidden.delete(c);
    for (const c of [...homeOf.keys()]) if (!c.parent) homeOf.delete(c);
  }
  /** 0 at the mouth .. 1 at the black point: how far down the tunnel the player is (0 when outside it). The screen's darkness follows it. */
  const depthOf = (T) => {
    if (!T?.ready || !T.inside(player.pos.x, player.pos.y, player.pos.z) || Math.abs(player.pos.y - T.y) > 6) return 0;
    const a = (player.pos.x - T.x) * T.ux + (player.pos.z - T.z) * T.uz, d = (a - DARK_FROM) / (T.L - DARK_TO - DARK_FROM);
    return Math.min(1, Math.max(0, d)) ** 1.5;
  };
  const inTunnel = (T) => !!T?.ready && T.inside(player.pos.x, player.pos.y, player.pos.z);
  const portalOf = (m) => (m === 1 ? world.tunnel : P.map2?.portal);

  /** where you appear in `dest`: in the tunnel, in the right-hand lane, facing the mouth */
  function arrival(dest) {
    if (dest === 2) return ARRIVE2();
    const t = world.tunnel, a = t.L - ARRIVE_FROM_MOUTH, lane = EXP6.laneCentre(1);
    return { x: t.x + t.ux * a + t.uz * lane, z: t.z + t.uz * a - t.ux * lane, yaw: Math.atan2(-t.ux, -t.uz), y: t.y };   // (the right-hand lane when facing the mouth)
  }
  function place(spot) {
    const y = (portalOf(P.T.dest)?.y ?? 0) + 2;
    if (player.car) { fleet.place(player.car, spot.x, spot.z, spot.yaw, y - 2); player.pos.x = spot.x; player.pos.z = spot.z; player.camYaw = spot.yaw + Math.PI; player.camNow = player.camDist; }
    else player.teleport(spot.x, spot.z, spot.yaw, y);
  }
  /** build Map 2 (once). Starts the moment you step into the tunnel, so it is usually ready by the time the screen is black. */
  function startLoad() {
    if (P.loadPromise || P.map2) return P.loadPromise;
    P.loadPromise = (async () => {
      try {
        const was = new Set(scene.children);
        P.map2 = await buildMap2({ scene, physics: world.physics, propMat: world.propMat, game: { fleet, player, store, world } }, (p, label) => { P.loadingP = p; P.loadLabel = label; });
        map2Set = new Set(scene.children.filter((c) => !was.has(c)));
        world.tunnel2 = P.map2.portal; P.map2.root.visible = true; applyVisibility();                              // (buildMap2 leaves its root hidden; now it is 'Map 2's own' and shown only while you are there)
      } catch (e) { console.error(e); P.error = String(e?.message ?? e); }
    })();
    return P.loadPromise;
  }
  async function load() {
    await startLoad();
    if (P.map2) P.T.state = 'swap';
    else { P.T.dest = P.active; P.T.state = 'in'; P.T.t = 0; notify(store, 'THE HIGHLANDS COULD NOT BE LOADED', 'warn'); }
  }
  const loadingText = () => `LOADING THE HIGHLANDS · ${Math.round(P.loadingP * 100)}%  ${P.loadLabel.toUpperCase()}`;
  const show = (fade, text) => { if (Math.abs(fade - P.shownFade) > 0.004 || fade === 0 !== (P.shownFade === 0) || text !== P.shownText) { P.shownFade = fade; P.shownText = text; store.set({ fade, fadeText: text }); } };
  const api = {
    get active() { return P.active; },
    get loaded() { return !!P.map2; },
    get busy() { return P.T.state !== 'idle'; },
    /** start the trip (the tunnel's trigger calls this; so can a test) */
    go(dest, instant = false) {
      if (P.T.state !== 'idle' || dest === P.active) return false;
      P.T = { ...newTransition(), state: 'out', dest }; if (instant) { P.T.t = FADE_SECONDS; P.T.fade = 1; }          // (instant: the screen is already black)
      store.set({ transition: true, fade: 1, fadeText: dest === 2 && !P.map2 ? loadingText() : dest === 2 ? 'ENTERING THE HIGHLANDS' : 'RETURNING TO MINING HAVEN' }); P.shownFade = 1; P.shownText = store.get().fadeText;
      return true;
    },
    update(dt) {
      const T = P.T;
      if (P.active === 2 && (scanT -= dt) <= 0) { scanT = 0.5; applyVisibility(); }                // (anything Map 1 adds while you are away is hidden too)
      if (T.state === 'idle') {
        const portal = portalOf(P.active); let d = depthOf(portal); if (P.error && P.active === 1) d = Math.min(d, 0.6);   // (a failed load never goes black)
        if (P.active === 1 && inTunnel(portal)) startLoad();                                  // (Map 2 starts building as soon as you are inside the tunnel)
        if (d >= 0.999) { api.go(P.active === 1 ? 2 : 1, true); return; }
        show(d, d > 0.3 && P.active === 1 && P.loadPromise && !P.map2 && !P.error ? loadingText() : '');
        return;
      }
      const r = stepTransition(T, T.state === 'loading' ? 0 : dt, { needsLoad: T.dest === 2, loaded: !!P.map2 });
      if (r.load) load();
      if (r.swap) {
        place(arrival(T.dest)); P.active = T.dest; applyVisibility();
        store.set({ map: P.active, region: P.active === 2 ? 'THE HIGHLANDS' : store.get().region, fadeText: P.active === 2 ? 'THE HIGHLANDS' : 'MINING HAVEN' });
      }
      if (T.state === 'loading') store.set({ fade: 1, fadeText: loadingText() }); else store.set({ fade: T.fade });
      if (r.done) { store.set({ transition: false, fade: 0, fadeText: '' }); P.shownFade = 0; P.shownText = ''; }
    },
    map2: () => P.map2,
    /** start building Map 2 now (an AORVIS contract there, an excavation there); safe to call again */
    preload() { startLoad(); },
    /** an object (a top-level child of the scene) belongs to map 1 or 2 from now on: it is drawn only while the player is in that map */
    setHome(obj, map) { if (map === 1) homeOf.delete(obj); else homeOf.set(obj, map); applyVisibility(); },
    /** how many top-level objects of each map are visible right now (the test: never both) */
    visibleCounts() { const sh = shared(); let m1 = 0, m2 = 0; for (const c of scene.children) { if (sh.has(c) || !c.visible) continue; if (map2Set?.has(c)) m2++; else m1++; } return { map1: m1, map2: m2 }; },
    P,
  };
  return api;
}
