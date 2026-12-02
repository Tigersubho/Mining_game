/** the player's looks: the blocky puppet (default) or a rigged 3D Polyfork character (public/models/*.glb, CC BY 4.0, see CREDITS.md) */
const pf = (id, name, blurb) => ({ badge: 'PF', name, blurb: `${blurb} Own clothes; tools, instruments and scuba gear work, the closet outfits do not change them.`, url: `/models/${id}.glb` });
export const SKINS = {
  classic: { name: 'CLASSIC', blurb: 'The blocky low-poly miner of Mining Haven. Light and quick, the default look.' },
  surveyor: pf('surveyor', 'BOB MUSTACHE', 'Bob Mustache: a veteran surveyor in site clothes, with real walk and run animations.'),
  baggage: pf('baggage', 'SYDNEY SPARKS', 'Sydney Sparks: ex-baggage handler in hi-vis and gloves, with real walk and run animations.'),
  engineer: pf('engineer', 'AMELIA WRENCH', 'Amelia Wrench: aircraft engineer in overalls and a tool belt, with real walk and run animations.'),
  erector: pf('erector', 'BIG JIM RIVET', 'Big Jim Rivet: steel erector in hard hat and harness belt, with real walk and run animations.'),
};
export const SKIN_IDS = Object.keys(SKINS);
export const SKIN_KEY = 'mining-haven-skin';

/** the skin kept from the last visit ('classic' when none, or when storage is blocked) */
export function savedSkin() {
  try { const k = typeof localStorage === 'undefined' ? null : localStorage.getItem(SKIN_KEY); return k in SKINS ? k : 'classic'; } catch { return 'classic'; }
}

/** put the body `next` where `prev` stands with the same clothes, tool, carried things, gear, pose and visibility; then drop `prev` */
export function swapChar(prev, next, { scuba = false, lamp = false } = {}) {
  const { held, sensor } = prev;
  prev.setHeld?.(null); prev.setSensorModel?.(null);                       // (the held things move over: they must not go down with the old body)
  next.setOutfit(prev.outfit); next.tool = prev.tool;
  next.setSensorModel(sensor); next.setHeld(held); next.setEquipped(prev.equipped);
  next.setScuba(scuba); next.setLamp?.(lamp);
  next.onImpact = prev.onImpact;
  next.root.position.copy(prev.root.position); next.root.rotation.copy(prev.root.rotation); next.root.visible = prev.root.visible;
  prev.root.parent?.add(next.root); prev.root.removeFromParent();
  prev.root.traverse((o) => o.geometry?.dispose());
}
