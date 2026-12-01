import { heightAt, waterLevelAt } from '../world/terrain.js';
import { fbm, noise2 } from '../noise.js';
import { nearRoad } from '../world/layout.js';

/**
 * What an airborne LiDAR sees. DSM = first return (canopy top), DTM = last return (bare earth). Water absorbs the near-infrared pulse: both read the water surface.
 * shortcut: vegetation is a noise model (dense tall jungle in the 210 degree sector, scattered trees elsewhere), not the real tree positions; upgrade by reading jungle.js instances.
 */
export function canopyAt(x, z) {
  const g = heightAt(x, z);
  if (g < waterLevelAt(x, z) + 0.3 || nearRoad(x, z) < 3) return 0;
  const ang = ((Math.atan2(z, x) * 180) / Math.PI + 360) % 360, jungle = Math.max(0, 1 - Math.abs(((ang - 210 + 540) % 360) - 180) / 70);
  const cover = fbm(x / 55, z / 55, 3, 733) * 0.9 + jungle * 0.55 - 0.45, crown = 0.6 + 0.4 * noise2(x / 6, z / 6, 91);
  return cover > 0 ? Math.min(24, cover * (6 + 26 * jungle) * crown * 1.6) : 0;
}

/** fills out.dsm / out.dtm (metres above datum) at (x, z); returns the DSM */
export function lidarAt(x, z, out) {
  const g = heightAt(x, z), w = waterLevelAt(x, z), dtm = g < w ? w : g, dsm = dtm + canopyAt(x, z);
  if (out) { out.dsm = dsm; out.dtm = dtm; }
  return dsm;
}
