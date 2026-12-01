import { engine } from './engine';
import { drawMinimapBg } from '../engine/minimap';

let base = null;
/** the island picture (terrain, water, roads, bridges, farms, landmarks) for map backgrounds, drawn once per game */
export function islandImage() {
  if (base) return base;
  const world = engine.current?.world;
  if (!world) return null;
  base = document.createElement('canvas'); base.width = base.height = 1024;
  drawMinimapBg(base, world.terrain);
  return base;
}
