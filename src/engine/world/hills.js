import { clamp, lerp, smoothstep } from '../math.js';

/** one tunnel ridge (a HILLS entry) applied to the height h at (x, z): the ground is raised over the tunnel, falling away to the sides */
export function hillAt(h, t, x, z) {
  if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1) return h;
  const dx = x - t.ax, dz = z - t.az, along = dx * t.ux + dz * t.uz, perp = Math.abs(dx * t.nx + dz * t.nz);
  if (along < -t.ramp || along > t.L + t.ramp || perp > t.w + t.blend) return h;
  const cover = smoothstep(0, t.ramp, along) * smoothstep(0, t.ramp, t.L - along), kk = clamp(along / t.ds, 0, t.prof.length - 1.001), ki = Math.floor(kk), track = t.prof[ki] + (t.prof[ki + 1] - t.prof[ki]) * (kk - ki);
  return Math.max(h, lerp(h, track + t.height * cover, 1 - smoothstep(t.w, t.w + t.blend, perp)));
}
