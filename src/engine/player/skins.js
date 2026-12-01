/** the player's looks: the blocky puppet (default) or one of two rigged 3D characters (public/models/hero.glb and hero_m.glb, see CREDITS.md) */
export const SKINS = {
  classic: { name: 'CLASSIC', blurb: 'The blocky low-poly miner of Mining Haven. Light and quick, the default look.' },
  hero_f: { badge: '3F', name: 'FEMALE', blurb: 'A rigged 3D woman with real walk and run animations. Every outfit, tool and instrument works on her too.', url: '/models/hero.glb' },
  hero_m: { badge: '3M', name: 'MALE', blurb: 'A rigged 3D man with real walk and run animations. Every outfit, tool and instrument works on him too.', url: '/models/hero_m.glb' },
  surveyor: { badge: 'PF', name: 'SURVEYOR', blurb: 'A rigged 3D surveyor in her own site clothes (Polyfork, trial). Tools, instruments and scuba gear work; the closet outfits do not change her clothes.', url: '/models/surveyor.glb' },
};
export const SKIN_IDS = Object.keys(SKINS);
export const SKIN_KEY = 'mining-haven-skin';

/** the skin kept from the last visit ('classic' when none, or when storage is blocked) */
export function savedSkin() {
  try { const k = typeof localStorage === 'undefined' ? null : localStorage.getItem(SKIN_KEY); return k === 'hero' ? 'hero_f' : k in SKINS ? k : 'classic'; } catch { return 'classic'; }   // ('hero' was the first saved name of the female skin)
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
