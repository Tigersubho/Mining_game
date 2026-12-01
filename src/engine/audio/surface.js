import { nearRoad } from '../world/layout.js';
import { inCity } from '../world/city.js';
import { heightAt, waterLevelAt, regionWeights } from '../world/terrain.js';


/** what is under the feet: a rough guess from the world (road, city paving, beach, construction yard, raised structure) */
export function surfaceAt(x, z, y, inside = false, wading = false) {
  if (wading) return 'water';
  const h = heightAt(x, z);
  if (inside) return 'stone';
  if (y > h + 0.6) return 'wood';                                      // on a bridge, deck, pier, stair or roof
  const road = nearRoad(x, z);
  if (road < 0.4 || inCity(x, z)) return 'stone';
  if (road < 3) return 'gravel';                                       // the road shoulder
  if (h < waterLevelAt(x, z) + 1.2) return 'sand';                     // the beach
  return regionWeights(x, z).construction > 0.5 ? 'dirt' : 'grass';
}
