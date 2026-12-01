import * as THREE from 'three';
import { COSTUMES, Puppet } from '../agents/puppet.js';
import { isFemale } from '../agents/gender.js';
import { bizOf } from '../world/bizHall.js';
import { EXPRESSWAY_ROUTE } from '../world/layout.js';
import { heightAt, waterLevelAt } from '../world/terrain.js';
import { CELL } from '../survey/grid.js';
import { fmtCoord } from '../../ui/format.js';

/**
 * NHIDCL (National Highways & Infrastructure Development Corporation Ltd), a government road agency in City 1 (the standard office building of world/bizHall.js, key 'nhidcl').
 * DGM PANDEY sits in the director's room, a Project Engineer at a desk, a clerk at reception. Walk up to PANDEY and press I:
 *   no order open -> he issues a LIDAR SURVEY WORK ORDER for a road corridor (LEN x WID m along the expressway); you fly the drone with the LiDAR over it;
 *   an order open -> he takes the report: the share of the corridor that has BOTH a DSM and a DTM reading must reach NEED, then he pays the fee.
 * Rules and state are pure (below, tested); the office talks through ats.say (the shared dialogue box) and pays through ats.credit.
 */
export const LEN = 400, WID = 120, NEED = 0.8, FEE = 4800;
const KEY = 'mining-haven-nhidcl-v1', REACH = 2.4;

export const newState = () => ({ seq: 0, order: null, done: 0, earned: 0 });
/** a corridor rectangle: centre, unit axis (u along the road), length, width */
export const rectOf = (pts) => { const a = pts[0], b = pts.at(-1), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { cx: (a[0] + b[0]) / 2, cz: (a[1] + b[1]) / 2, ux: (b[0] - a[0]) / d, uz: (b[1] - a[1]) / d, len: LEN, wid: WID }; };
/** the 2 m survey cells of a corridor, as [i, j] pairs */
export function cellsOf(r) {
  const out = [], px = -r.uz, pz = r.ux;
  for (let u = -r.len / 2 + 1; u < r.len / 2; u += CELL) for (let v = -r.wid / 2 + 1; v < r.wid / 2; v += CELL) out.push([Math.floor((r.cx + r.ux * u + px * v) / CELL), Math.floor((r.cz + r.uz * u + pz * v) / CELL)]);
  return out;
}
/** share (0..1) of the corridor's cells for which has(i, j) is true */
export const coverage = (r, has) => { const c = cellsOf(r); let n = 0; for (const [i, j] of c) if (has(i, j)) n++; return c.length ? n / c.length : 0; };
/** the next work order of `S`, or null when the road has no suitable dry straight stretch; `pts` = the road's [x, z] points */
export function issue(S, pts, dry = (x, z) => heightAt(x, z) > waterLevelAt(x, z) + 0.5) {
  if (S.order) return S.order;
  const spans = [];
  for (let i = 0; i < pts.length; i++) {
    let k = i, s = 0; while (k + 1 < pts.length && s < LEN) { s += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); k++; }
    if (s < LEN) break;
    const r = rectOf([pts[i], pts[k]]), straight = Math.hypot(pts[k][0] - pts[i][0], pts[k][1] - pts[i][1]) > LEN * 0.92;
    if (straight && [-0.5, 0, 0.5].every((a) => [-0.5, 0, 0.5].every((b) => dry(r.cx + r.ux * a * LEN - r.uz * b * WID, r.cz + r.uz * a * LEN + r.ux * b * WID)))) { spans.push(r); i = k; }
  }
  if (!spans.length) return null;
  const r = spans[S.seq % spans.length]; S.seq++;
  return (S.order = { id: `NH-${S.seq}`, ...r, fee: FEE });
}
/** Pandey's verdict on a report: { ok, pct }; an accepted one closes the order and records the fee */
export function submit(S, pct) {
  const o = S.order; if (!o) return { ok: false, pct: 0 };
  if (pct < NEED) return { ok: false, pct };
  S.done++; S.earned += o.fee; S.order = null; return { ok: true, pct, fee: o.fee, id: o.id };
}

const COST = {
  nhPandey: { shirt: 0xf1efe6, pants: 0x2b2f38, jacket: 0x3a4250, tie: 0x1f5f3f, badge: true, glasses: true, boots: 0x15181c, hair: 0x9a9aa0 },
  nhEngineer: { shirt: 0xe3e8ec, pants: 0x3a3f36, vest: 0xff7a1a, boots: 0x2b2420, hat: { kind: 'hard', color: 0xffffff }, hold: { kind: 'clipboard', color: 0x2f3640 }, hair: 0x2a1d14 },
  nhClerk: { shirt: 0xf2e6e0, pants: 0x3a2f3a, jacket: 0x5a3a4a, badge: true, boots: 0x1a1a1c, hair: 0x2a1d14 },
};

export function createNhidcl({ scene, propMat, player, ats, survey }) {
  Object.assign(COSTUMES, COST);
  const b = bizOf('nhidcl'); if (!b) return { people: [], update() {} };
  let S = newState(); try { const t = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY); if (t) S = { ...S, ...JSON.parse(t) }; } catch { /* a bad save: start fresh */ }
  const save = () => { try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* quota */ } };
  const root = new THREE.Group(); root.name = 'NHIDCL'; scene.add(root);
  const tag = (text, sub) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d');
    g.fillStyle = '#14181d'; g.globalAlpha = 0.85; g.fillRect(0, 6, 256, 66); g.globalAlpha = 1; g.fillStyle = '#9ad6a0'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 38); g.fillStyle = '#cfd6dc'; g.font = '18px sans-serif'; g.fillText(sub, 128, 62);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.0, 0.31, 1); s.position.y = 2.2; return s;
  };
  const people = [];
  const person = (costume, name, title, spot, anim, sitting, seed) => {
    const p = new Puppet(costume, propMat, seed, { female: isFemale(name) }); root.add(p.root); const t = tag(name, title); if (t) p.root.add(t);
    const n = { p, name, title, x: spot.x, z: spot.z, y: b.Y, h: spot.h, base: spot.h, anim, sitting, turnTo: 0 }; p.place(n.x, n.y, n.z, n.h); people.push(n); return n;
  };
  const pandey = person('nhPandey', 'PANDEY', 'DGM NHIDCL', b.boss.seat, 'sit', true, 41);
  person('nhEngineer', 'ROY', 'Project Engineer', b.staff[0], 'type', true, 42);
  const clerk = person('nhClerk', 'MEENA', 'Clerk, Reception', b.recept, 'idle', false, 43);

  const has = () => { const a = survey.channels.get('lidar.dsm'), d = survey.channels.get('lidar.dtm'); return a && d ? (i, j) => !Number.isNaN(a.cell(i, j)) && !Number.isNaN(d.cell(i, j)) : () => false; };
  const pctNow = () => (S.order ? coverage(S.order, has()) : 0);
  let pct = 0, t = 0;
  const where = (o) => { const c = fmtCoord(o.cx, o.cz); return `E ${c.e} N ${c.n}`; };
  const bearing = (o) => { const a = ((Math.atan2(o.ux, -o.uz) * 180) / Math.PI + 360) % 180; return `${Math.round(a)} / ${Math.round(a + 180)} degrees`; };

  function talk() {
    pandey.turnTo = 8;
    if (!S.order) {
      const o = issue(S, EXPRESSWAY_ROUTE.route?.pts ?? []);
      if (!o) return ats.say('PANDEY', ['I have no corridor to survey just now. Come back later.'], null, true);
      save(); pct = 0;
      return ats.say('PANDEY', [
        `Work order ${o.id}: a LiDAR survey of the expressway corridor, ${o.len} m long and ${o.wid} m wide, centred at ${where(o)}, along ${bearing(o)}. It is marked on your HUD.`,
        'Fit the LiDAR to the drone (U menu), launch it and fly lines over the strip. It must be the drone: the scanner is too delicate for anything else. Fly higher for a wider swath, lower for finer data.',
        `I need ${Math.round(NEED * 100)} % of the strip covered by both the surface (DSM) and the bare-earth (DTM) returns. Bring the report here and I pay Rs ${o.fee}.`,
      ], null, true);
    }
    pct = pctNow();
    const order = S.order, r = submit(S, pct);
    if (!r.ok) {
      const lack = Math.round((NEED - pct) * order.len * order.wid);
      return ats.say('PANDEY', [`I cannot accept ${order.id}. Only ${Math.round(pct * 100)} % of the corridor has both DSM and DTM data; I need ${Math.round(NEED * 100)} %.`, `About ${lack} m2 more to fly, centred at ${where(order)}. Fly higher for a wider swath, and cover the whole width.`], null, true);
    }
    save(); pct = 0; ats.credit(r.fee, `NHIDCL: LiDAR survey ${r.id}`, r.id);
    ats.say('PANDEY', [`Report for ${r.id} accepted: ${Math.round(r.pct * 100)} % coverage. Receipt NHR-${S.done}: Rs ${r.fee} paid to you (income tax applies).`, 'Good work. Ask me again when you want the next corridor.'], null, true);
  }

  ats.providers ??= [];
  ats.providers.push(() => {
    if (player.car || player.drone || player.seat || !b.inside(player.pos.x, player.pos.z, 0) || Math.abs(player.pos.y - b.Y) > 2.5) return null;
    if (Math.hypot(player.pos.x - b.boss.stand.x, player.pos.z - b.boss.stand.z) < REACH) return { d: 1, id: 'nh-pandey', text: S.order ? `SUBMIT THE LIDAR REPORT TO PANDEY (${Math.round(pct * 100)} % COVERED)` : 'ASK PANDEY FOR A LIDAR SURVEY WORK ORDER', act: talk };
    if (Math.hypot(player.pos.x - clerk.x, player.pos.z - clerk.z) < REACH + 0.4) return { d: 1.5, id: 'nh-clerk', text: 'TALK TO MEENA (RECEPTION)', act: () => { clerk.turnTo = 6; ats.say('MEENA', ['NHIDCL. DGM Pandey is in the first office on the left: work orders for LiDAR surveys, and he takes the reports.'], null, true); } };
    return null;
  });
  ats.extObjective = () => {
    if (!S.order) return null; const o = S.order;
    return pct >= NEED ? { text: 'LIDAR SURVEY COVERED: SUBMIT THE REPORT TO PANDEY AT NHIDCL (CITY 1).', x: b.front.x, z: b.front.z, label: 'NHIDCL' }
      : { text: `NHIDCL ${o.id}: FLY THE LIDAR DRONE OVER THE CORRIDOR (${Math.round(pct * 100)} / ${Math.round(NEED * 100)} %).`, x: o.cx, z: o.cz, label: 'LIDAR CORRIDOR' };
  };

  const ang = (a, c) => { let d = c - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  return {
    people, state: () => S,
    update(dt) {
      if (S.order && (t -= dt) <= 0) { t = 2; pct = pctNow(); }
      for (const n of people) {
        const dist = Math.hypot(player.pos.x - n.x, player.pos.z - n.z), on = dist < 160; n.p.root.visible = on; if (!on) continue;
        n.turnTo = Math.max(0, n.turnTo - dt);
        const want = n.turnTo > 0 || (n === clerk && dist < 6) ? Math.atan2(player.pos.x - n.x, player.pos.z - n.z) : n.base;
        n.h += ang(n.h, want) * Math.min(1, dt * 5);
        n.p.animate(dt, n.anim, 0, n.sitting); n.p.place(n.x, n.y, n.z, n.h);
      }
    },
  };
}
