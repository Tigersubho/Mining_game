import * as THREE from 'three';
import { COSTUMES, Puppet } from '../agents/puppet.js';
import { MUNICIPALITIES } from '../world/municipal.js';
import { isFemale } from '../agents/gender.js';
import { hallOf, hallRoute } from '../world/townHall.js';

/**
 * The people of the two Town Halls, each persistent and unique (built once, never again): the Mayor (seated at his desk in his own office), the receptionist
 * behind the reception counter and two clerks at their desks.
 *  - Walk up to the Mayor and press I: he stays at his desk, turns to you and speaks; he assigns a bridge of HIS city, the rate is negotiated in the J tab.
 *  - If you speak to him while he is away from his desk he first walks back and sits, then talks to you there.
 * Pure rules: gameplay/mayor/model.js; shared state: mayors.js; the building and its routes: world/townHall.js.
 */
const SUIT = { shirt: 0xf4f1ea, pants: 0x1a2030, jacket: 0x1a2030, tie: 0x1c2c4a, badge: true, glasses: true, boots: 0x0e0e10, hair: 0xa4a4a8 };
export const HALL_COSTUMES = {
  mayorAndrew: { ...SUIT },
  mayorDipankar: { shirt: 0xf2e9d6, pants: 0x3a3226, jacket: 0x14523c, tie: 0xd4af37, badge: true, boots: 0x15100a, hair: 0x1a1410 },
  hallReception: { shirt: 0xe8f0f4, pants: 0x2a3340, jacket: 0x3a4a58, tie: 0xd4af37, badge: true, boots: 0x15181c, hair: 0x2a1d14 },
  hallClerk: { shirt: 0xdfe8ee, pants: 0x30363f, tie: 0x14523c, glasses: true, boots: 0x1a1a1c, hair: 0x3a2a1c },
  hallClerk2: { shirt: 0xf2e6e0, pants: 0x3a2f3a, jacket: 0x5a3a4a, glasses: true, boots: 0x1a1a1c, hair: 0x2a1d14 },
};
const CITY_FOLK = { city1: { mayor: 'mayorAndrew', clerks: ['hallClerk', 'hallClerk2'], recept: 'hallReception', names: ['RAJ', 'SUNITA', 'LATA'] }, city2: { mayor: 'mayorDipankar', clerks: ['hallClerk2', 'hallClerk'], recept: 'hallReception', names: ['BHASKAR', 'ANJALI', 'PRIYA'] } };
const WALK = 1.3, REACH = 1.7, AWAY_LIMIT = 40;   // m/s; how close he stops to the player; if you are further than this from the hall's door a Mayor never leaves his office
const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function createTownHalls({ scene, propMat, player, store, ats, mayors }) {
  Object.assign(COSTUMES, HALL_COSTUMES);
  const root = new THREE.Group(); root.name = 'TOWN HALLS'; scene.add(root);
  const tag = (text, sub) => {
    if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = 256; c.height = 80; const g = c.getContext('2d');
    g.fillStyle = '#14181d'; g.globalAlpha = 0.85; g.fillRect(0, 6, 256, sub ? 66 : 46); g.globalAlpha = 1; g.fillStyle = '#e0b45a'; g.font = 'bold 32px sans-serif'; g.textAlign = 'center'; g.fillText(text, 128, 38);
    if (sub) { g.fillStyle = '#cfd6dc'; g.font = '18px sans-serif'; g.fillText(sub, 128, 62); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.0, 0.31, 1); s.position.y = 2.2; return s;
  };
  const people = [];
  const person = (key, costume, name, title, x, z, y, h, anim, sitting = false, seed = 1) => {
    const p = new Puppet(costume, propMat, seed, { female: isFemale(name) }); root.add(p.root); const t = tag(name, title); if (t) p.root.add(t);
    const n = { key, p, name, title, x, z, y, h, base: h, anim, sitting, dist: 0, turnTo: 0, mode: 'seated', path: [], then: null }; p.place(x, y, z, h); people.push(n); return n;
  };
  const halls = {};
  for (const m of MUNICIPALITIES) {
    const hl = hallOf(m.id), f = CITY_FOLK[m.id], Y = hl.Y;
    const mayor = person(`mayor-${m.mayor.id}`, f.mayor, m.mayor.name, m.mayor.title, hl.mayor.seat.x, hl.mayor.seat.z, Y, hl.mayor.h, 'sit', true, m.id === 'city1' ? 3 : 5);
    const reception = person(`reception-${m.id}`, f.recept, f.names[0], 'Reception', hl.reception.clerk.x, hl.reception.clerk.z, Y, hl.reception.clerk.h, 'idle', false, 7);
    const clerks = hl.staff.map((s, i) => person(`clerk-${m.id}-${i + 1}`, f.clerks[i], f.names[i + 1], i ? 'City Administration' : 'Administration', s.seat.x, s.seat.z, Y, s.h, 'type', true, 8 + i));
    halls[m.id] = { m, hl, mayor, reception, clerks, rest: { x: hl.mayor.seat.x, z: hl.mayor.seat.z, h: hl.mayor.h } };
  }
  // ---------------------------------------------------------------- office routines: the clerks and the receptionist get up now and then, walk through the doors on an errand, wait, and come back
  const rnd = (n) => { n.rs = ((n.rs ?? (n.key.length * 977 + 31)) * 9301 + 49297) % 233280; return n.rs / 233280; };
  for (const H of Object.values(halls)) {
    const hl = H.hl, rooms = hl.rooms;
    H.clerks.forEach((n, i) => {
      const st = hl.staff[i], stand = hl.F.P(st.u, st.v + 1.3);
      n.home = { x: n.x, z: n.z, h: n.base, sitting: true }; n.stand = stand; n.timer = 25 + rnd(n) * 60;
      n.errands = [hl.F.P(rooms[1].uc, 11.2), hl.F.P(rooms[3].uc, 10.8), hl.F.P(rooms[i ? 0 : 2].uc + 1, 10.8), hl.F.P(hl.mayor.room.uc, 9.6)];   // the records shelves, the meeting room, the other office, the Mayor's door
    });
    const rc = H.reception; rc.home = { x: rc.x, z: rc.z, h: rc.base, sitting: false }; rc.stand = { x: rc.x, z: rc.z }; rc.timer = 30 + rnd(rc) * 50;
    rc.errands = [hl.F.P(-hl.W / 4 + 5, 3.2), hl.F.P(hl.W / 4, 2.4), hl.F.P(0, 4.6)];                                        // across the waiting hall to the notice board, the benches, the middle
  }
  function staffStep(n, H, dt) {
    if (n.mode === 'seated' || n.mode == null) {
      if (dist(n.x, n.z) > 70) return;                                                                                 // (nobody is watching: the office rests)
      if ((n.timer -= dt) > 0) return;
      const e = n.errands[Math.floor(rnd(n) * n.errands.length)];
      if (n.home.sitting) { n.x = n.stand.x; n.z = n.stand.z; n.sitting = false; }
      n.path = hallRoute(H.hl, { x: n.x, z: n.z }, e).map((q) => [q.x, q.z]); n.mode = 'walk'; n.anim = 'walk'; return;
    }
    if (n.mode === 'walk' || n.mode === 'back') {
      const tgt = n.path[0];
      if (!tgt) {
        if (n.mode === 'walk') { n.mode = 'wait'; n.anim = 'idle'; n.timer = 6 + rnd(n) * 5; n.base = n.h; return; }
        n.x = n.home.x; n.z = n.home.z; n.h = n.home.h; n.base = n.home.h; n.sitting = n.home.sitting; n.anim = n.home.sitting ? 'type' : 'idle'; n.mode = 'seated'; n.timer = 40 + rnd(n) * 70; return;
      }
      const dx = tgt[0] - n.x, dz = tgt[1] - n.z, d = Math.hypot(dx, dz), st = 1.2 * dt;
      n.base = Math.atan2(dx, dz); n.h += angTo(n.h, n.base) * Math.min(1, dt * 9);
      if (d <= st) { n.x = tgt[0]; n.z = tgt[1]; n.path.shift(); } else { n.x += (dx / d) * st; n.z += (dz / d) * st; }
      return;
    }
    if (n.mode === 'wait') {
      if ((n.timer -= dt) <= 0) { n.path = hallRoute(H.hl, { x: n.x, z: n.z }, n.home.sitting ? n.stand : n.home).map((q) => [q.x, q.z]); n.mode = 'back'; n.anim = 'walk'; }
    }
  }
  const dist = (x, z) => Math.hypot(player.pos.x - x, player.pos.z - z);
  const inHall = (H, pad = 0) => H.hl.inside(player.pos.x, player.pos.z, pad) && Math.abs(player.pos.y - H.hl.Y) < 2.5;

  // ---------------------------------------------------------------- the Mayor on the move: rise, walk through the doors, wait, walk back, sit
  const standUp = (H) => { const M = H.mayor, s = H.hl.mayor.stand; M.x = s.x; M.z = s.z; M.sitting = false; M.anim = 'idle'; };
  function goTo(H, target, then) {
    const M = H.mayor; if (M.mode === 'seated') standUp(H);
    M.path = hallRoute(H.hl, { x: M.x, z: M.z }, target).map((q) => [q.x, q.z]); M.mode = 'walk'; M.then = then; M.anim = 'walk';
  }
  function goBack(H, then) {
    const M = H.mayor, s = H.hl.mayor.stand;
    if (M.mode === 'seated') { then?.(); return; }
    M.path = [...hallRoute(H.hl, { x: M.x, z: M.z }, s).map((q) => [q.x, q.z])]; M.mode = 'back'; M.then = then; M.anim = 'walk'; M.sitting = false;
  }
  function sitDown(H) { const M = H.mayor, r = H.rest; M.x = r.x; M.z = r.z; M.base = r.h; M.h = r.h; M.sitting = true; M.anim = 'sit'; M.mode = 'seated'; const f = M.then; M.then = null; f?.(); }
  function stepMayor(H, dt) {
    const M = H.mayor;
    if (M.mode !== 'walk' && M.mode !== 'back') return;
    const tgt = M.path[0];
    if (!tgt) { if (M.mode === 'back') return sitDown(H); M.mode = 'wait'; M.anim = 'idle'; M.turnTo = 8; const f = M.then; M.then = null; f?.(); return; }
    const dx = tgt[0] - M.x, dz = tgt[1] - M.z, d = Math.hypot(dx, dz), st = WALK * dt;
    M.base = Math.atan2(dx, dz); M.h += angTo(M.h, M.base) * Math.min(1, dt * 9);
    if (d <= st) { M.x = tgt[0]; M.z = tgt[1]; M.path.shift(); } else { M.x += (dx / d) * st; M.z += (dz / d) * st; }
  }

  // ---------------------------------------------------------------- talking to the Mayor (he stays at his desk)
  const mayorLines = (m) => [`Good day. I am ${cap(m.mayor.name)}, ${m.mayor.title}.`, 'I run the city’s infrastructure projects. Bridge monitoring is the work order I need you for.'];
  function converse(id) {
    const { m } = halls[id], who = m.mayor.name;
    ats.say(who, mayorLines(m), () => {
      const r = mayors.request(m.mayor.id);
      if (r.ok) ats.say(who, [`Here is your work order: continuous monitoring of ${r.contract.bridgeName}.`, 'What would you charge for it? Open your J tab and propose a rate for every ten minutes. You are paid automatically every ten minutes once the City Council has the report.'], () => ats.openClient(), false);
      else if (r.contract) ats.say(who, [`We were still talking about ${r.contract.bridgeName}. Tell me your rate, in your J tab.`], () => ats.openClient(), false);
      else ats.say(who, [r.reason, 'Come back later: there will be more work.'], null, true);
    }, false);
  }
  /** the player speaks to the Mayor: if he is not at his desk he walks back and sits first */
  function talkMayor(id) {
    const H = halls[id], M = H.mayor; M.turnTo = 8;
    if (M.mode === 'seated') return converse(id);
    ats.say(H.m.mayor.name, ['One moment, let me sit down at my desk.'], () => goBack(H, () => { M.turnTo = 8; const s = H.hl.mayor.stand; if (dist(s.x, s.z) < 6 || inHall(H)) converse(id); }), true);
  }
  const talkReception = (id) => { const H = halls[id]; H.reception.turnTo = 6; ats.say(H.reception.name, [`Welcome to the ${H.m.name} Town Hall.`, `The Mayor, ${cap(H.m.mayor.name)}, is in his office at the back, through the door at the far end of the corridor. Records and the City Administration are along the same corridor.`], null, true); };
  ats.providers ??= [];
  ats.providers.push(() => {
    if (player.car || player.drone || player.seat) return null;
    for (const [id, H] of Object.entries(halls)) {
      if (!inHall(H, 0)) continue;
      const M = H.mayor, s = H.hl.mayor.stand;
      if (Math.hypot(player.pos.x - M.x, player.pos.z - M.z) < 2.8 || (M.mode === 'seated' && dist(s.x, s.z) < 2.6)) return { d: 1, id: `mayor-${id}`, text: `TALK TO MAYOR ${H.m.mayor.name}`, act: () => talkMayor(id) };
      if (dist(H.hl.reception.stand.x, H.hl.reception.stand.z) < 2.4) return { d: 1.5, id: `reception-${id}`, text: 'TALK TO RECEPTION', act: () => talkReception(id) };
    }
    return null;
  });

  const A = {
    people, halls, talkMayor,
    update(dt) {
      for (const H of Object.values(halls)) {
        for (const n of [...H.clerks, H.reception]) staffStep(n, H, dt);
        stepMayor(H, dt);
        const M = H.mayor;                                                                   // you walked away while he was coming: he goes back (the offer stays in J)
        if (M.mode === 'walk' && !inHall(H, -AWAY_LIMIT) && dist(M.x, M.z) > AWAY_LIMIT) goBack(H);
        if (M.mode === 'wait' && !M.then && !ats.dialog && ats.panel !== 'client') { M.waitT = (M.waitT ?? 0) + dt; if (M.waitT > 4) { M.waitT = 0; goBack(H); } } else M.waitT = 0;
      }
      for (const n of people) {
        n.dist = dist(n.x, n.z); const on = n.dist < 160; n.p.root.visible = on; if (!on) continue;
        n.turnTo = Math.max(0, n.turnTo - dt);
        if (n.mode === 'seated' || n.mode === 'wait' || n.key.startsWith('clerk') || n.key.startsWith('reception')) { const want = n.turnTo > 0 ? Math.atan2(player.pos.x - n.x, player.pos.z - n.z) : n.base; n.h += angTo(n.h, want) * Math.min(1, dt * 5); }   // turn to the player while talking, back afterwards
        n.p.animate(dt, n.anim, n.anim === 'walk' ? 1.1 : 0, n.sitting); n.p.place(n.x, n.y, n.z, n.h);
      }
    },
    /** the Mayors who exist (exactly one each) */
    mayorsList: () => Object.values(halls).map((H) => H.mayor),
  };
  return A;
}
