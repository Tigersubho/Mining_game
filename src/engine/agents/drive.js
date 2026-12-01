import { clamp, damp } from '../math.js';

/**
 * Driving model for every road vehicle (pure, no rendering). Speeds in m/s.
 *   top = top speed, boost = top speed while boosting, accel = m/s^2, turn = max steering rate (rad/s),
 *   cruise = what the AI drives at when nobody is at the wheel.
 */
/** top speeds are hard limits (km/h): taxi 20, private cars 24 (sedan and GMC), mining pickup 19, safari jeep 14, site truck 15 (all raised by 7 km/h); boost no longer exceeds them */
export const SPECS = {
  car: { name: 'Sedan', top: 6.666, boost: 6.666, accel: 9, turn: 1.7, cruise: 6.666, len: 4.6 },
  police: { name: 'Police car', top: 7.4, boost: 7.4, accel: 9, turn: 1.7, cruise: 6.4, len: 4.6 },
  taxi: { name: 'Taxi', top: 5.555, boost: 5.555, accel: 8, turn: 1.7, cruise: 5.555, len: 4.9 },
  gmc: { name: 'GMC Sierra', top: 6.666, boost: 6.666, accel: 10, turn: 1.5, cruise: 6.666, len: 5.9 },
  pickup: { name: 'Mining Truck', top: 5.277, boost: 5.277, accel: 6, turn: 1.1, cruise: 5.277, len: 10.5 },
  jeep: { name: 'Safari Jeep', top: 3.888, boost: 3.888, accel: 9, turn: 1.9, cruise: 3.888, len: 3.8 },
  tractor: { name: 'Tractor', top: 15.944, boost: 19.944, accel: 2.5, turn: 1.1, cruise: 5.144, len: 4.4 },
  bike: { name: 'Motorbike', top: 55 / 3.6, boost: 60 / 3.6, accel: 9, turn: 2.3, cruise: 5, len: 2.1 },
  tuktuk: { name: 'Tuk-tuk', top: 45 / 3.6, boost: 50 / 3.6, accel: 5, turn: 1.8, cruise: 4, len: 2.8 },
  heli: { name: 'Helicopter', top: 100 / 3.6, boost: 100 / 3.6, accel: 4.5, turn: 1.25, cruise: 5, len: 9, flies: true, climb: 5.5, ceiling: 160 },
  // ---- the Highlands airbase aircraft. Speeds relative to the helicopter (SPECS.heli.top = 100 km/h):
  //   plane2    top 200 km/h (2.0x), cruise 180 (1.8x), rotation 70 km/h, stall 61 km/h   - light twin-seater, nimble
  //   plane6    top 250 km/h (2.5x), cruise 230 (2.3x), rotation 85 km/h, stall 72 km/h   - heavier: slower to accelerate, climb and turn
  //   cargoheli top  70 km/h (0.7x), climb 3 m/s (heli 5.5), turn 0.55 rad/s (heli 1.25)  - flown with the helicopter model (vehicles.js `fly`)
  // `plane: true` = fixed wing (stepPlane below): accel = thrust m/s^2 at full throttle (drag makes `top` the terminal speed), turn = yaw rate at cruise speed,
  // stall = minimum airspeed to stay up, rotate = speed at which pulling up leaves the runway, climb / dive = m/s at full Space / C, sink = m/s of the stall drop,
  // bank = visual roll, wid = wing span (collision / camera), ceiling = metres above the ground.
  plane2: { name: 'Two-seater Plane', top: 200 / 3.6, boost: 200 / 3.6, accel: 4.0, turn: 0.6, cruise: 180 / 3.6, len: 8.4, wid: 10, flies: true, plane: true, stall: 61 / 3.6, rotate: 70 / 3.6, climb: 9, dive: 6.5, sink: 7, bank: 0.6, thrRate: 0.5, ceiling: 600 },
  plane6: { name: 'Six-seater Plane', top: 250 / 3.6, boost: 250 / 3.6, accel: 3.4, turn: 0.45, cruise: 230 / 3.6, len: 11.6, wid: 14, flies: true, plane: true, stall: 72 / 3.6, rotate: 85 / 3.6, climb: 7, dive: 6, sink: 7.5, bank: 0.5, thrRate: 0.4, ceiling: 700 },
  cargoheli: { name: 'Cargo Helicopter', top: 70 / 3.6, boost: 70 / 3.6, accel: 2.2, turn: 0.55, cruise: 12, len: 22, wid: 7, flies: true, climb: 3, ceiling: 140 },
  boat: { name: 'River Boat', top: 22 / 3.6, boost: 22 / 3.6, accel: 2.2, turn: 0.8, cruise: 4.8, len: 6.4, boat: true },
  ptruck: { name: 'Pickup truck', top: 80 / 3.6, boost: 80 / 3.6, accel: 8, turn: 1.4, cruise: 5.5, len: 5.9 },
  sitetruck: { name: 'Site Truck', top: 4.166, boost: 4.166, accel: 4, turn: 1.2, cruise: 4.144, len: 6.5 },
};
export const BOOST_DRAIN = 0.28; // fraction of the boost tank per second
export const BOOST_REGEN = 0.12;
export const WHEELBASE_SPEED = 4; // below this speed the car can barely steer

/**
 * One physics step. s = { v (signed forward speed), h (heading), boost (0..1 tank) }.
 * ctl = { throttle -1..1, steer -1..1 (right = +), boost: bool, brake: bool }.
 * Returns the new state plus `boosting`. Steering is reversed when going backwards, like a real car.
 */
export function stepDrive(s, spec, ctl, dt) {
  const boosting = !!ctl.boost && s.boost > 0.02 && ctl.throttle > 0.1;
  const top = boosting ? spec.boost : spec.top;
  const target = ctl.throttle >= 0 ? ctl.throttle * top : ctl.throttle * spec.top * 0.3;
  let v = s.v;
  const accel = spec.accel * (boosting ? 1.7 : 1);
  if (ctl.brake) v -= Math.sign(v) * Math.min(Math.abs(v), spec.accel * 2.2 * dt);
  else if (Math.abs(ctl.throttle) < 0.05) v -= Math.sign(v) * Math.min(Math.abs(v), spec.accel * 0.45 * dt); // coast
  else if (Math.sign(v) !== 0 && Math.sign(v) !== Math.sign(target)) v -= Math.sign(v) * Math.min(Math.abs(v), spec.accel * 2 * dt); // brake before reversing
  else v += clamp(target - v, -spec.accel * 1.5 * dt, accel * dt);
  const grip = clamp(Math.abs(v) / WHEELBASE_SPEED, 0, 1) / (1 + (Math.abs(v) / spec.top) * 1.4);
  const h = s.h - ctl.steer * spec.turn * grip * Math.sign(v || 1) * dt;
  const boost = clamp(s.boost + (boosting ? -BOOST_DRAIN : BOOST_REGEN) * dt, 0, 1);
  return { v, h, boost, boosting };
}

// ------------------------------------------------------------------ fixed-wing aircraft (pure: state in, state out)
const G = 9.81;
const HARD_LANDING = 6;   // m/s of sink at touch-down above which the aircraft bounces instead of settling (never a crash)
/** a stopped aeroplane on the ground at height y facing h */
export const newPlaneState = (h = 0, y = 0) => ({ v: 0, h, y, vy: 0, pitch: 0, roll: 0, thr: 0, air: false });

/**
 * One flight step of an arcade aeroplane (SPECS.plane2 / plane6). s = { v forward speed m/s (negative = taxiing backwards), h heading, y height, vy climb m/s,
 * pitch nose-up angle (rad), roll bank (+ = right), thr engine power 0..1, air }.  ctl = { throttle -1..1 (W / S: the power lever; S brakes on the ground),
 * steer -1..1 (A / D, right = +), lift -1..1 (Space pulls up / C pushes down), brake (parked: the engine idles and the brakes are on) }.
 * env = { ground } : the surface under the aircraft (terrain, deck, roof or water level).
 *   - on the ground it rolls (power - drag, brakes, a little nose-wheel steering, slow reverse) and leaves it only above `spec.rotate` with Space held;
 *   - in the air the engine fixes the speed (terminal speed at full power = spec.top; a dive adds a little, a climb takes some away; hard clamp at top),
 *     Space / C set the climb / descent rate, A / D yaw with bank;
 *   - below `spec.stall` the wings stop lifting: the nose drops and it sinks (`spec.sink` m/s), the dive brings the speed back;
 *   - touch-down: gentle (< HARD_LANDING m/s) it settles and rolls out; harder it bounces once or twice; it never goes through the ground, and a low flare limits the sink rate.
 * Returns the new state plus { stall, touch (sink rate at touch-down, 0 otherwise), agl (height above the ground) }.
 */
export function stepPlane(s, sp, ctl, dt, env) {
  const g = env.ground, throttle = clamp(ctl.throttle ?? 0, -1, 1), lift = clamp(ctl.lift ?? 0, -1, 1), steer = clamp(ctl.steer ?? 0, -1, 1);
  let { v, h, y, vy, pitch, roll, thr, air } = s, touch = 0, rollT = 0, pitchT = 0;
  thr = ctl.brake ? Math.max(0, thr - 1.5 * dt) : clamp(thr + throttle * (sp.thrRate ?? 0.5) * dt, 0, 1);
  const drag = sp.accel / sp.top;
  if (!air) {                                                                      // ---- on the ground
    if (thr <= 0.01 && throttle < 0 && !ctl.brake && v <= 0.05) v = Math.max(v - 1.2 * dt, -3);   // S at idle, stopped: taxi backwards
    else if (v < 0) v = Math.min(0, v + 3 * dt);
    else {
      v += (sp.accel * thr - drag * v) * dt; v -= Math.min(v, 0.35 * dt);          // thrust, drag, rolling friction
      if (ctl.brake || throttle < 0) v = Math.max(0, v - 6 * dt);                  // the brakes
    }
    h -= steer * sp.turn * 0.7 * clamp(Math.abs(v) / 5, 0, 1) / (1 + Math.abs(v) / sp.rotate) * (v < 0 ? -1 : 1) * dt;
    if (v >= sp.rotate && lift > 0.25) { air = true; vy = Math.max(vy, 1.5); }     // pulled up past rotation speed: lift-off
    else { y = g; vy = 0; }
    pitchT = air ? 0.12 : v >= sp.rotate * 0.9 && lift > 0.25 ? 0.1 : 0;
  }
  if (air) {                                                                       // ---- flying
    const lf = clamp((v - sp.stall) / (0.4 * sp.stall), 0, 1), agl = y - g;       // lf: how much lift the wings give (0 = stalled)
    const cmd = lift > 0 ? lift * sp.climb * (0.4 + 0.6 * thr) : lift * sp.dive;
    let vyT = lf * cmd - (1 - lf) * sp.sink - lf * 1.5 * clamp(1 - thr / 0.15, 0, 1);   // (power right back: a gentle glide down)
    vyT = Math.max(vyT, -(0.6 + 0.5 * Math.max(0, agl)));                            // flare: close to the ground it can only sink gently
    if (agl >= sp.ceiling) vyT = Math.min(vyT, 0);
    vy = damp(vy, vyT, 1.6, dt);
    const gamma = Math.atan2(vy, Math.max(v, 6));
    v = Math.max(0, v + (sp.accel * thr - drag * v - G * (vy < 0 ? 0.35 : 0.15) * Math.sin(gamma)) * dt);
    h -= steer * sp.turn * clamp(v / sp.cruise, 0.35, 1) * (0.3 + 0.7 * lf) * dt;
    rollT = steer * sp.bank * (0.4 + 0.6 * lf);
    pitchT = clamp(gamma, -0.5, 0.4) - (1 - lf) * 0.2;
    y += vy * dt;
    if (y - g > sp.ceiling) { y = g + sp.ceiling; vy = Math.min(vy, 0); }
    if (y <= g) {                                                                  // touch-down
      touch = Math.max(0, -vy); y = g;
      if (touch > (sp.hard ?? HARD_LANDING)) { vy = touch * 0.25; v *= 0.92; } else { air = false; vy = 0; }
    }
  }
  v = clamp(v, -3, sp.top);
  pitch = damp(pitch, pitchT, 3, dt); roll = damp(roll, rollT, 4, dt);
  return { v, h, y, vy, pitch, roll, thr, air, stall: air && v < sp.stall, touch, agl: y - g };
}
