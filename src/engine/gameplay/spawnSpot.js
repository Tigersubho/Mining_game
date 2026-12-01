import { wetAt } from '../agents/safety.js';

/**
 * A spot near the player where an NPC can step into the scene: 11-20 m away, dry, level with the player (not on a roof, not inside
 * a building), with nothing solid in between, and behind or beside the camera (never in view, never in the way).
 * `inside(x, z, pad)` (optional) says whether a point is inside the interior the player is standing in: then the spot stays inside it.
 */
export function findSpot(player, col, { inside = null } = {}) {
  const f = player.facing, fx = Math.sin(f), fz = Math.cos(f), indoors = !!inside?.(player.pos.x, player.pos.z, 0.5);
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2 + 0.3, r = (indoors ? 5 : 11) + (k % 5) * (indoors ? 0.9 : 2.2), x = player.pos.x + Math.sin(a) * r, z = player.pos.z + Math.cos(a) * r;
    if ((x - player.pos.x) * fx + (z - player.pos.z) * fz > 0.25 * r) continue;
    if (indoors && !inside(x, z, 1.0)) continue;
    const y = col?.surfaceY ? col.surfaceY(x, z, player.pos.y + 6) : player.pos.y;
    if (y === null || Math.abs(y - player.pos.y) > 1.6 || (!indoors && wetAt(x, z))) continue;
    if (col?.cast) { const dd = Math.hypot(player.pos.x - x, player.pos.z - z); if (col.cast(x, y + 1.2, z, (player.pos.x - x) / dd, 0, (player.pos.z - z) / dd, dd - 0.8) !== null) continue; }   // (a unit direction: the distance is in metres, and the player's own body is not in the way)
    return { x, z, y };
  }
  return null;
}
