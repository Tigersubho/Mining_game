/**
 * Underground the third-person camera must stay in the open air of the cave. March the camera ray from the look target in 0.4 m steps and stop at the
 * last point that is inside the cave's open space and below its ceiling. Returns the (possibly shorter) camera distance; never longer than `want`.
 */
export function caveCameraDist(caves, pos, t, d, want, step = 0.4) {
  const cave = caves.find((c) => pos.y >= c.floorY - 1 && pos.y <= c.floorY + c.height + 1 && c.open(pos.x, pos.z));
  if (!cave) return want;
  const top = cave.floorY + cave.height - 0.45;
  let ok = 0;
  for (let s = step; s <= want + 1e-6; s += step) {
    if (t.y + d.y * s > top || !cave.open(t.x + d.x * s, t.z + d.z * s)) break;
    ok = s;
  }
  return Math.max(1.0, Math.min(want, ok));
}
