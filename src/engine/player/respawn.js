import { MAP2, SEA } from '../world/map2Terrain.js';

/** the safe place to put you back: Map 1 = its spawn; Map 2 = the beach settlement, just inside the pier gate (on the pier road, facing the sea) */
export function respawnPoint(map, spawn1 = { x: 0, z: 0, yaw: 0 }) {
  if (map === 2) return { x: MAP2.cx + SEA.oil.x, z: MAP2.cz - 1408, yaw: Math.PI };
  return { x: spawn1.x, z: spawn1.z, yaw: spawn1.yaw ?? 0 };
}
