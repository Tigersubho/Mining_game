import * as THREE from 'three';
import { COSTUMES, Puppet } from '../agents/puppet.js';
import { isFemale } from '../agents/gender.js';
import * as CL from './ats/clients.js';
import { allBiz } from '../world/bizHall.js';

/**
 * The people of the four businessmen's companies (world/bizHall.js): each has its Director (the businessman, at his desk), a receptionist, two staff at their
 * desks and an accountant in the accounts department. They are persistent and never leave their building: a businessman does NOT come to you.
 *  - Walk up to the Director and press I: he offers a survey work order (accept it in the panel), asks for the final report after the excavation, or tells you
 *    what is still open. The work order is then surveyed through AORVIS (RJD) and excavated by ATS Mining (rules: gameplay/ats/clients.js, state: ats.js).
 *  - Walk up to the accountant and press I: you are paid (1.5 times the ore's value) once the Director has your final report.
 */
const REACH = 2.4;
const STAFF_NAMES = { city1: ['RITA', 'SAMIR'], city2: ['BINITA', 'DEBA'] };

export function createCompanies({ scene, propMat, player, ats }) {
  Object.assign(COSTUMES, CL.BIZ_COSTUMES);
  const root = new THREE.Group(); root.name = 'COMPANIES'; scene.add(root);
  const tag = (text, sub) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d');
    g.fillStyle = '#14181d'; g.globalAlpha = 0.85; g.fillRect(0, 6, 256, sub ? 66 : 46); g.globalAlpha = 1; g.fillStyle = '#9ad6a0'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 38);
    if (sub) { g.fillStyle = '#cfd6dc'; g.font = '18px sans-serif'; g.fillText(sub, 128, 62); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.0, 0.31, 1); s.position.y = 2.2; return s;
  };
  const people = [], byKey = {};
  const person = (biz, role, costume, name, title, spot, anim, sitting, seed) => {
    const p = new Puppet(costume, propMat, seed, { female: isFemale(name) }); root.add(p.root); const t = tag(name, title); if (t) p.root.add(t);
    const n = { biz: biz.key, role, p, name, title, x: spot.x, z: spot.z, y: biz.Y, h: spot.h, base: spot.h, anim, sitting, turnTo: 0, dist: 1e9 };
    p.place(n.x, n.y, n.z, n.h); people.push(n); return n;
  };
  for (const b of allBiz()) {
    const co = CL.companyOf(b.key), names = STAFF_NAMES[b.city] ?? STAFF_NAMES.city1, sd = (b.key.length * 7) % 9;
    const boss = person(b, 'boss', co.costume, co.name, `Director · ${co.company}`, b.boss.seat, 'sit', true, sd + 1);
    const acct = person(b, 'acct', co.accountant.costume, co.accountant.name, 'Accounts', b.acct.seat, 'type', true, sd + 2);
    const rec = person(b, 'recept', co.staff[0], names[0], 'Reception', b.recept, 'idle', false, sd + 3);
    const st = b.staff.map((sp, i) => person(b, 'staff', co.staff[i % co.staff.length], names[i % names.length], 'Office staff', sp, 'type', true, sd + 4 + i));
    byKey[b.key] = { b, co, boss, acct, rec, st };
  }
  const dist = (x, z) => Math.hypot(player.pos.x - x, player.pos.z - z);
  const inBiz = (b) => b.inside(player.pos.x, player.pos.z, 0) && Math.abs(player.pos.y - b.Y) < 2.5;

  // ---------------------------------------------------------------- what the I key does here
  ats.providers ??= [];
  ats.providers.push(() => {
    if (player.car || player.drone || player.seat) return null;
    for (const [key, H] of Object.entries(byKey)) {
      if (!inBiz(H.b)) continue;
      const c = ats.clientJobs?.().find((j) => j.client === key) ?? null;
      if (dist(H.b.boss.stand.x, H.b.boss.stand.z) < REACH) return { d: 1, id: `boss-${key}`, text: c?.status === CL.JOB.EXCAVATED ? `GIVE THE FINAL REPORT TO ${H.co.name}` : `TALK TO ${H.co.name}`, act: () => { H.boss.turnTo = 8; ats.talkBoss(key); } };
      if (dist(H.b.acct.stand.x, H.b.acct.stand.z) < REACH) return { d: 1, id: `acct-${key}`, text: c?.status === CL.JOB.REPORTED ? `COLLECT PAYMENT FROM ${H.co.accountant.name}` : `TALK TO ${H.co.accountant.name} (ACCOUNTS)`, act: () => { H.acct.turnTo = 8; ats.collectPay(key); } };
      if (dist(H.rec.x, H.rec.z) < REACH + 0.4) return { d: 1.5, id: `rec-${key}`, text: 'TALK TO RECEPTION', act: () => { H.rec.turnTo = 6; ats.say(H.rec.name, [`Welcome to ${H.co.company}.`, `${H.co.name} is in his office, the first door on the left. Accounts is the room at the back right: the accountant pays work orders there.`], null, true); } };
    }
    return null;
  });

  const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  return {
    people, byKey,
    update(dt) {
      for (const n of people) {
        n.dist = dist(n.x, n.z); const on = n.dist < 160; n.p.root.visible = on; if (!on) continue;
        n.turnTo = Math.max(0, n.turnTo - dt);
        const want = n.turnTo > 0 || (n.role === 'recept' && n.dist < 6) ? Math.atan2(player.pos.x - n.x, player.pos.z - n.z) : n.base;
        n.h += angTo(n.h, want) * Math.min(1, dt * 5);
        n.p.animate(dt, n.anim, 0, n.sitting); n.p.place(n.x, n.y, n.z, n.h);
      }
    },
  };
}
