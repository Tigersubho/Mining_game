import { Batch } from '../world/batch.js';

/**
 * Casino animations and hand props for the blocky Puppet (agents/puppet.js).
 * Every pose is a pure function of the phase `ph` (period 2*PI) and returns the bone targets Puppet.animate damps towards:
 *   al ar (arm swing, x: negative = raised forward, -PI = straight up)   alz arz (arm out sideways, z: right arm + = outward, left arm - = outward)
 *   l r (legs x)   lean (torso x)   ty tz (torso turn / roll)   pitch (hips x)   hy (hips turn)   hx (hips slide sideways)   hipY (hip height)
 *   hdx hdy hdz (head nod / turn / roll).   Missing keys mean 0 (hipY 0.92).
 * `sit` = seated (the legs stay bent in the chair whatever the pose says).
 * Local +z of the right arm points UP when the arm is held horizontal, so props are built with their long axis along z.
 */
const S = Math.sin, C = Math.cos, clamp01 = (v) => Math.max(0, Math.min(1, v));
const sm = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
/** a smooth 0..1..0 bump with a pause at 0 and a hold at 1, once per period */
const env = (ph) => sm((S(ph) - 0.15) * 2.2);
const mix = (a, b, t) => a + (b - a) * t;

export const CASINO_POSES = {
  /** raise the glass to the mouth, tip the head back, lower, pause (standing or seated) */
  drink: { rate: 1.6, fn: (ph, sit) => { const e = env(ph); return { ar: mix(sit ? -0.9 : -0.35, -2.3, e), arz: -0.15 * e, al: sit ? -0.7 : 0.02, hdx: -0.28 * e, lean: sit ? 0.05 : 0 }; } },
  /** club groove: hips sway, both arms up pumping in turn */
  dance1: { rate: 6, fn: (ph) => ({ hx: 0.05 * S(ph), hipY: 0.92 - 0.05 * (0.5 + 0.5 * C(2 * ph)), tz: 0.1 * S(ph), ar: -2.4 + 0.4 * S(2 * ph), al: -2.4 - 0.4 * S(2 * ph), arz: 0.25, alz: -0.25, l: 0.3 * S(ph), r: -0.3 * S(ph), hdz: -0.1 * S(ph), hdx: 0.08 * C(2 * ph) }) },
  /** showgirl: big alternating hip swing, arm waves, knees slightly bent */
  dance2: { rate: 4, fn: (ph) => ({ hx: 0.1 * S(ph), hy: 0.35 * S(ph), tz: -0.12 * S(ph), hipY: 0.86, ar: -1.2 + 0.7 * S(ph), arz: 0.5, al: -1.2 - 0.7 * S(ph), alz: -0.5, l: -0.2 + 0.25 * S(ph), r: -0.2 - 0.25 * S(ph), hdz: 0.1 * S(ph) }) },
  /** stage line: arms out, high kicks left and right in turn */
  dance3: { rate: 5, fn: (ph) => ({ arz: 1.4, alz: -1.4, ar: -0.1, al: -0.1, r: -1.2 * Math.max(0, S(ph)), l: -1.2 * Math.max(0, -S(ph)), hipY: 0.92 + 0.03 * Math.abs(S(ph)), ty: 0.2 * S(ph), lean: -0.05, hdx: -0.1 }) },
  /** dealer: both hands flick cards forward in a sweep, torso turning a little */
  deal: { rate: 5, fn: (ph) => ({ ar: -1.45 + 0.3 * S(ph), arz: -0.25 + 0.5 * S(ph), al: -1.35 + 0.25 * S(ph + 2.4), alz: 0.3 - 0.4 * S(ph + 2.4), ty: 0.18 * S(ph), lean: 0.12, hdx: 0.15 }) },
  /** seated player: right hand pushes chips / pulls a card, left hand at the chin, now and then a head shake */
  gamble: { rate: 1.3, fn: (ph) => { const e = env(ph), g = Math.max(0, S(ph - 1)) ** 4; return { ar: -1.0 - 0.5 * e, arz: -0.1 - 0.2 * e, al: -2.2, alz: 0.25, lean: 0.1 + 0.05 * e, hdx: 0.1, hdy: 0.35 * S(ph * 6) * g }; } },
  /** at a slot machine: pull the lever down and up, then watch the reels */
  slot: { rate: 1.4, fn: (ph) => { const e = env(ph); return { ar: mix(-1.9, -0.5, e), arz: 0.1, al: 0.02, lean: 0.08 + 0.05 * e, hdx: 0.1 * (1 - e) - 0.05 * e, hdy: 0.08 * S(ph * 3) * (1 - e) }; } },
  /** waitress: right arm held out flat under a tray, walking (speed as for 'walk'; 0 = standing) */
  tray: { rate: (sp) => 3 + sp * 2.2, fn: (ph, sit, sp) => { const s = sp > 0.05 ? S(ph) * Math.min(0.75, 0.3 + sp * 0.25) : 0; return { l: s, r: -s, al: -s, ar: -1.45, arz: -0.1, lean: 0.04 }; } },
  cheer: { rate: 8, fn: (ph) => ({ ar: -2.7 + 0.2 * S(ph), al: -2.7 - 0.2 * S(ph), arz: 0.35, alz: -0.35, hipY: 0.92 + 0.06 * Math.abs(S(ph)), hdx: -0.2 }) },
  clap: { rate: 10, fn: (ph) => { const c = 0.5 + 0.5 * S(ph); return { ar: -1.35, al: -1.35, arz: -0.2 - 0.3 * c, alz: 0.2 + 0.3 * c, lean: 0.05, hdx: -0.05 }; } },
  /** bartender: shake the shaker, then pour into the glass held in the left hand */
  bartend: { rate: 1.6, fn: (ph) => { const w = sm(S(ph) * 3), k = S(8 * ph) * w; return { ar: mix(-1.5, -1.9 + 0.25 * k, w), arz: mix(-0.2, 0, w), al: mix(-1.0, -1.9 + 0.25 * S(8 * ph + 1), w), tz: 0.05 * k, lean: 0.1, hdx: 0.1 }; } },
  /** croupier: flick the wheel (hand circles), then point */
  spin: { rate: 1.5, fn: (ph) => { const w = sm(S(ph) * 3); return { ar: mix(-1.5, -1.3 + 0.25 * S(4 * ph), w), arz: mix(-0.1, -0.2 + 0.25 * C(4 * ph), w), al: 0.02, lean: 0.1, ty: 0.2 * w, hdx: 0.12 }; } },
  /** talking with the hand: small beats */
  talk: { rate: 4, fn: (ph) => ({ ar: -1.0 + 0.3 * S(ph) + 0.15 * S(2 * ph + 1), arz: -0.2, al: 0.02, hdx: 0.04 * S(2 * ph), hdy: 0.12 * S(ph), lean: 0.03 }) },
};
export const CASINO_ANIMS = Object.keys(CASINO_POSES);

// ---- hand props: coloured primitives merged into one mesh, drawn in the arm's own frame (hand at y = -0.6; z = up when the arm is horizontal)
const Y = -0.6, AX = Math.PI / 2;
const up = (b, z, rt, rb, h, c, y = Y, seg = 8) => b.cyl(0, y, z, rt, rb, h, c, seg, 0, AX);
const PROPS = {
  glass: (b) => { up(b, 0.09, 0.05, 0.04, 0.12, 0xd8eef5); up(b, 0.085, 0.04, 0.035, 0.1, 0xc8892a); },
  mug: (b) => { up(b, 0.09, 0.055, 0.05, 0.13, 0xd9962a); up(b, 0.16, 0.056, 0.056, 0.02, 0xf6f2e8); b.box(0.07, Y, 0.09, 0.025, 0.03, 0.08, 0xd8eef5); },
  cocktail: (b, o) => { up(b, 0.07, 0.01, 0.01, 0.08, 0xd8eef5); up(b, 0.03, 0.04, 0.04, 0.012, 0xd8eef5); up(b, 0.14, 0.07, 0.005, 0.07, 0xe8527a); b.box(0.04, Y, 0.18, 0.04, 0.04, 0.04, o?.garnish ?? 0x62d96a); },
  tray: (b) => { up(b, 0.03, 0.2, 0.2, 0.02, 0xc9ccd0, -0.72, 12); up(b, 0.11, 0.04, 0.035, 0.1, 0xd8eef5, -0.72); up(b, 0.1, 0.05, 0.045, 0.1, 0xc8892a, -0.66); up(b, 0.09, 0.04, 0.03, 0.08, 0xe8527a, -0.78); },
  shaker: (b) => { up(b, 0.12, 0.05, 0.04, 0.2, 0xbfc4c9); up(b, 0.24, 0.03, 0.05, 0.05, 0xbfc4c9); up(b, 0.28, 0.01, 0.03, 0.04, 0x8a9096); },
  cards: (b) => { for (let i = 0; i < 4; i++) { b.box(0, -0.64 - i * 0.012, 0.08, 0.07, 0.1, 0.004, 0xf4f4f0, 0, 0, -0.45 + i * 0.3); b.box(0.005, -0.67 - i * 0.012, 0.08, 0.02, 0.02, 0.006, i % 2 ? 0x1a1a1a : 0xb02a2a, 0, 0, -0.45 + i * 0.3); } },
  chips: (b) => { for (let i = 0; i < 6; i++) up(b, 0.04 + i * 0.024, 0.05, 0.05, 0.022, [0xc42a1a, 0xf4f4f0, 0x2a2a2a, 0x2f7a3a, 0x2a4d8f, 0xd4af37][i], -0.66); },
};
export const PROP_KINDS = Object.keys(PROPS);

/** one prop as a Mesh in the arm's frame; `opts.garnish` colours a cocktail's garnish */
export function makeProp(kind, material, opts) {
  const f = PROPS[kind]; if (!f) throw new Error(`unknown prop ${kind}`);
  const b = new Batch(); f(b, opts); return b.build(material, { receiveShadow: false });
}

/** what each casino role does: costume key (puppet COSTUMES), female body, default animation, and the props in the right / left hand */
export const CASINO_ROLES = {
  dealer: { costume: 'dealer', anim: 'deal', right: 'cards' },
  croupier: { costume: 'croupier', anim: 'spin', right: 'chips' },
  cocktailWaitress: { costume: 'cocktailWaitress', female: true, anim: 'tray', right: 'tray' },
  showgirl: { costume: 'showgirl', female: true, anim: 'dance2' },
  bartender: { costume: 'bartender', anim: 'bartend', right: 'shaker', left: 'glass' },
  valet: { costume: 'valet', anim: 'idle' },
  securityGuard: { costume: 'securityGuard', anim: 'idle' },
  doorman: { costume: 'doorman', anim: 'idle' },
  cashier: { costume: 'cashier', anim: 'talk', right: 'chips' },
  highRoller: { costume: 'highRoller', female: true, anim: 'sitDrink', right: 'cocktail' },
  gamblerMan1: { costume: 'gamblerMan1', anim: 'sitGamble', right: 'chips' },
  gamblerMan2: { costume: 'gamblerMan2', anim: 'slot' },
  gamblerWoman1: { costume: 'gamblerWoman1', female: true, anim: 'sitGamble', right: 'cards' },
  gamblerWoman2: { costume: 'gamblerWoman2', female: true, anim: 'slot' },
  dj: { costume: 'dj', anim: 'dance1' },
  crooner: { costume: 'crooner', anim: 'talk', right: 'glass' },
};
