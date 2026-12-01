/**
 * Pure rules of the lighting stack that the engine, the HUD and the tests share (no GL, no allocation per call except where noted).
 *   lightTier(quality, govLevel)   what the lighting may use at a quality setting: bloom, glow sprites, pooled real lights, headlamp cone, camera-near glow cap
 *   clockInfo(mode, hour)          the HUD clock: { phase, icon, time } (time only in AUTO)
 *   gearGlow(night)                0..1 how much hand sensors / rover bar / drone lenses glow
 *   propLightsOn(night)            do the survey rover and drone switch their night lights on?
 *   nearFade(d, near, far)         0..1: a glow / beam that fades out as it gets close to the camera (caps additive overdraw)
 */
export const POOL_BY_QUALITY = { low: 3, medium: 5, high: 8 };
/** KNOBS per quality. glowNearPx: the biggest a glow sprite may get near the camera (pixels, 0 = no sprites); bloom: the post-process; cone: the faint headlamp cone mesh */
export const LIGHT_QUALITY = {
  low: { bloom: false, sprites: false, pool: POOL_BY_QUALITY.low, glowNearPx: 0, cone: false, propGlow: false },
  medium: { bloom: false, sprites: true, pool: POOL_BY_QUALITY.medium, glowNearPx: 64, cone: true, propGlow: true },
  high: { bloom: true, sprites: true, pool: POOL_BY_QUALITY.high, glowNearPx: 96, cone: true, propGlow: true },
};
const TIER = {};
/** the lighting tier for the chosen quality and the adaptive governor's level (1+: no bloom; 2+: half the pooled lights; 3: no headlamp cone). Cached objects: never allocates. */
export function lightTier(quality = 'high', gov = 0) {
  const q = LIGHT_QUALITY[quality] ? quality : 'high', g = Math.max(0, Math.min(3, gov | 0)), key = `${q}${g}`;
  if (!TIER[key]) {
    const b = LIGHT_QUALITY[q];
    TIER[key] = Object.freeze({
      quality: q, gov: g, bloom: b.bloom && g === 0, sprites: b.sprites, glowNearPx: g >= 2 ? Math.min(b.glowNearPx, 48) : b.glowNearPx,
      pool: Math.max(1, Math.round(b.pool * (g >= 2 ? 0.5 : 1))), cone: b.cone && g < 3, propGlow: b.propGlow,
    });
  }
  return TIER[key];
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const nearFade = (d, near = 2, far = 8) => sstep(near, far, d);
export const gearGlow = (night) => sstep(0.04, 0.3, night);
/** the survey rover / drone switch their lights on from about EVENING (E.night 0.06) */
export const propLightsOn = (night) => night > 0.06;

const pad2 = (n) => (n < 10 ? `0${n}` : `${n}`);
/** 'hh:mm' of an hour of the day (0..24, any real number) */
export function fmtHour(hour) {
  const h = ((hour % 24) + 24) % 24; let hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  if (mm >= 60) { mm = 0; hh = (hh + 1) % 24; }
  return `${pad2(hh)}:${pad2(mm)}`;
}
/** which look is the clock showing at this hour (matches the timeOfDay keys: day 6.5..17, evening 17..21, dawn 5..6.5, night otherwise) */
export function phaseAtHour(hour) {
  const h = ((hour % 24) + 24) % 24;
  return h >= 6.5 && h < 17 ? 'DAY' : h >= 17 && h < 21 ? 'EVENING' : h >= 5 && h < 6.5 ? 'DAWN' : 'NIGHT';
}
const ICON = { DAY: 'sun', DAWN: 'dusk', EVENING: 'dusk', NIGHT: 'moon' };
/** the HUD clock for a time-of-day mode ('day' | 'evening' | 'night' | 'auto') and the clock hour */
export function clockInfo(mode, hour) {
  const phase = mode === 'auto' ? phaseAtHour(hour) : mode === 'evening' ? 'EVENING' : mode === 'night' ? 'NIGHT' : 'DAY';
  return { phase, icon: ICON[phase], time: mode === 'auto' ? fmtHour(hour) : null, mode };
}
