/**
 * The cross-sections of the divided roads (pure data: the terrain worker needs them without loading the whole world).
 * Lateral layout from the centre line: median half-width `m`, then `lanes` lanes of `laneW`, then a paved shoulder `sh`. Right-hand traffic.
 */
export const HWY4 = { id: 'hwy4', lanes: 2, laneW: 3.6, m: 1.5, sh: 1.4, name: '4-LANE HIGHWAY' };
export const EXP6 = { id: 'exp6', lanes: 3, laneW: 3.7, m: 2.0, sh: 2.6, name: '6-LANE EXPRESSWAY' };
/** the airbase approach (Map 2): one lane each way with a slim concrete median, 2 m shoulders: what a remote hill base needs instead of the 6-lane expressway */
export const AIRROAD = { id: 'airroad', lanes: 1, laneW: 3.9, m: 1.0, sh: 2.0, name: 'BASE ACCESS ROAD' };
for (const s of [HWY4, EXP6, AIRROAD]) { s.half = s.m + s.lanes * s.laneW + s.sh; s.width = 2 * s.half; s.laneCentre = (k) => s.m + (k + 0.5) * s.laneW; }
