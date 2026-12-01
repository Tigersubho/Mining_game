import { CITY2 } from '../config.js';

/**
 * The two municipalities. Everything about a city (its name, its Mayor, its Town Hall) is DATA here: change a name in this file and the
 * whole game follows. Bridges belong to the city whose centre is nearest (the unified registry: gameplay/bridges.js).
 */
export const MUNICIPALITIES = [
  { id: 'city1', name: 'CITY 1', short: 'CITY 1', centre: { x: 0, z: 132 }, hall: 'hall1', mayor: { id: 'andrew', name: 'ANDREW', title: 'Mayor of City 1' } },
  { id: 'city2', name: CITY2.name, short: 'CITY 2', centre: { x: CITY2.x, z: CITY2.z }, hall: 'hall2', mayor: { id: 'dipankar', name: 'DIPANKAR', title: `Mayor of ${CITY2.name}` } },
];
export const municipalityById = (id) => MUNICIPALITIES.find((m) => m.id === id) ?? null;
export const mayorById = (id) => MUNICIPALITIES.find((m) => m.mayor.id === id)?.mayor ?? null;
export const cityOfMayor = (mayorId) => MUNICIPALITIES.find((m) => m.mayor.id === mayorId) ?? null;
/** the city a point belongs to: the nearest centre */
export function cityOfPoint(x, z) {
  let best = MUNICIPALITIES[0], bd = Infinity;
  for (const m of MUNICIPALITIES) { const d = Math.hypot(x - m.centre.x, z - m.centre.z); if (d < bd) { bd = d; best = m; } }
  return best.id;
}
