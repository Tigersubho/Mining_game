/**
 * The miner's headlamp (pure battery model). Off by default: caves and deep water are genuinely dark until you switch it on (L).
 * It runs for 15 minutes on a full battery, then cuts out; the battery recharges slowly while the lamp is off
 * (faster in daylight, at the surface).
 */
export const LAMP_SECONDS = 15 * 60;
export const LAMP_LOW = 15; // % at which the warning shows

export const newLamp = () => ({ on: false, battery: 100, warned: false });

/**
 * One step. `dark` = the player is somewhere only the lamp lights (inside a cave, or deep under water).
 * Returns { lamp, event } where event is 'low' | 'flat' | 'charged' | null.
 */
export function stepLamp(l, dt, { dark = false } = {}) {
  let { on, battery, warned } = l, event = null;
  if (on) {
    battery = Math.max(0, battery - (100 / LAMP_SECONDS) * dt);
    if (battery <= 0) { on = false; event = 'flat'; }
    else if (battery < LAMP_LOW && !warned) { warned = true; event = 'low'; }
  } else {
    const was = battery;
    battery = Math.min(100, battery + (dark ? 0.4 : 3) * dt);
    if (battery > LAMP_LOW + 10) warned = false;
    if (was < 100 && battery >= 100) event = 'charged';
  }
  return { lamp: { on, battery, warned }, event };
}

export function toggleLamp(l) {
  if (!l.on && l.battery <= 0.5) return { lamp: l, event: 'flat' };
  return { lamp: { ...l, on: !l.on }, event: null };
}

/**
 * What the two lamp lights should do: a WIDE beam (fills the tunnel round you) and a REACH beam (a narrow, long one that lights the way
 * ahead). Stronger in a cave, tinted and shorter under water, dimming as the battery runs flat.
 * Look: both cones are soft (full penumbra on the wide one) with a gentler falloff than the old 1/d (decay 1.25 wide / 1.1 reach, intensities raised to match), a slight
 * warm tint (0xffe9c4), no flicker (the only change over time is the smooth battery fade). `cone` (0..1) = how visible the faint additive light cone mesh is: only in a cave
 * (dust) or under water, never in open air. Pass `out` to reuse one object per frame (the engine does: nothing is allocated).
 */
export const BEAM_LOOK = { angle: 0.95, penumbra: 1.0, decay: 1.25, reachAngle: 0.24, reachPenumbra: 0.75, reachDecay: 1.1, warm: 0xffe9c4, coneCave: 0.13, coneWater: 0.17 };
const OFF = () => ({ intensity: 0, reach: 0, distance: 40, reachDistance: 60, color: 0xffe9c4, cone: 0, ...BEAM_SHAPE() });
const BEAM_SHAPE = () => ({ angle: BEAM_LOOK.angle, penumbra: BEAM_LOOK.penumbra, decay: BEAM_LOOK.decay, reachAngle: BEAM_LOOK.reachAngle, reachPenumbra: BEAM_LOOK.reachPenumbra, reachDecay: BEAM_LOOK.reachDecay });
export function lampBeam(l, { cave = 0, underwater = false } = {}, out = null) {
  const o = out ?? OFF();
  o.angle = BEAM_LOOK.angle; o.penumbra = BEAM_LOOK.penumbra; o.decay = BEAM_LOOK.decay; o.reachAngle = BEAM_LOOK.reachAngle; o.reachPenumbra = BEAM_LOOK.reachPenumbra; o.reachDecay = BEAM_LOOK.reachDecay;
  if (!l.on || l.battery <= 0) { o.intensity = 0; o.reach = 0; o.distance = 40; o.reachDistance = 60; o.color = BEAM_LOOK.warm; o.cone = 0; return o; }
  const fade = l.battery < LAMP_LOW ? 0.45 + 0.55 * (l.battery / LAMP_LOW) : 1;
  if (underwater) { o.intensity = 105 * fade; o.reach = 165 * fade; o.distance = 36; o.reachDistance = 60; o.color = 0xcff6ff; o.cone = BEAM_LOOK.coneWater * fade; return o; }
  const base = 36 + 80 * cave;
  o.intensity = base * fade; o.reach = base * 1.7 * fade; o.distance = 46; o.reachDistance = 95; o.color = BEAM_LOOK.warm; o.cone = BEAM_LOOK.coneCave * Math.min(1, cave * 1.6) * fade;
  return o;
}
