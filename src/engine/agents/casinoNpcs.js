import { Puppet } from './puppet.js';
import { CASINO_ROLES } from './casinoPoses.js';
import { loadGlb } from './glbPuppet.js';
import { GlbDancer, SHOWGIRL_URL } from './glbDancer.js';
import { NAMES } from './jobs.js';
import { findPath, loopRoute, blocked, OBSTACLES } from './casinoNav.js';
import { mulberry32 } from '../noise.js';
import {
  CASINO, FLOOR, TABLES, SLOTS, BAR, STAGE, BOOTHS, LOUNGE, RESTAURANT, CASHIER, VALET, ENTRANCES, world, local,
} from '../world/casinoLayout.js';

/**
 * The casino's people: 110 puppets (cap 110) with tiny brains. Workers and seated players are static (posed only when the player is near);
 * guards, waitresses and wanderers walk waypoint loops in LOCAL casino coordinates, routed round columns and fixtures (casinoNav.js).
 * The four showgirls swap to the Polyfork body (agents/glbDancer.js) once its file arrives; they stay puppets when it cannot be had.
 * Wire: `const cas = createCasinoNpcs({ scene, propMat, player }); ... cas.update(dt)` each frame; `cas.npcs[i].name / .job` feed the NPC tag
 * (`${name} - ${job}`, same shape as npcs.people[i]: puppet, name, job; plus x/z = WORLD position for the nearest-NPC test).
 */
export const CASINO_NPC_CAP = 110;
export const NEAR = 30, HIDE = 60, MAX_DRAWN = 45, SAME_FLOOR = 5;   // animate within NEAR; draw only on your floor, within HIDE, the MAX_DRAWN nearest (weak integrated GPUs)
export const SIT_DY = 0;                      // seated feet offset from the floor (tune with the chair models)
export const WANDER_X = [-18.5, -9.2, 4.7, 18.7, 33, 46], WANDER_Z = [-43, -31, -19, -7];   // aisle grid of the gaming hall (every edge is a straight clear walk)
/** guard patrols (ground floor) */
export const SECURITY_ROUTES = [
  [[-18.5, -7], [-18.5, -43], [-9.2, -43], [-9.2, -7]], [[4.7, -7], [4.7, -43], [18.7, -43], [18.7, -7]],
  [[-66, 4], [-66, -43], [-18.5, -43], [-18.5, 4]], [[33, 4], [33, -43], [46, -43], [46, 4]],
].map((stops) => loopRoute('ground', stops));
/** waitress loops: gaming hall, bar, nightclub (first), lounge (first) */
export const WAITRESS_LOOPS = [
  ['ground', [[-18.5, -43], [-9.2, -43], [4.7, -43], [18.7, -43], [33, -43], [33, -19], [18.7, -19], [4.7, -19], [-9.2, -19], [-18.5, -19]]],
  ['ground', [[52, -43], [52, -10], [45, -10], [45, -43]]],
  ['first', [[-14, -12], [-14, 12], [10, 12], [10, -12]]],
  ['first', [[33, -18], [33, 24], [49, 24], [49, -18]]],
].map(([level, stops]) => ({ level, pts: loopRoute(level, stops) }));
/** extra patrons: restaurant [table, seat], the club dance floor [x, z], the high-limit tables [table id, seat] */
const DINERS = [[0, 0], [0, 1], [1, 1], [3, 0], [3, 1], [5, 0]];
const CLUBBERS = [[-17.5, -40], [-11, -37], [-16, -31], [-4, -40]];
const HIGH_LIMIT = [['hl-0', 0], ['hl-1', 3]];
const PLAYERS = ['gamblerMan1', 'gamblerMan2', 'gamblerWoman1', 'gamblerWoman2'];
const JOB = { dealer: 'Dealer', croupier: 'Croupier', cocktailWaitress: 'Cocktail Waitress', showgirl: 'Showgirl', bartender: 'Bartender', valet: 'Valet', securityGuard: 'Security', doorman: 'Doorman', cashier: 'Cashier', highRoller: 'High-limit Guest', dj: 'DJ', crooner: 'Poker Player' };
const SERVE_BACK = 6;                          // how far back along her route a delivering waitress appears
const wrap = (a) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

/** inside the casino pad? (player world pos) */
export const inCasino = (player) => !!player && (player.pos.x - CASINO.x) ** 2 + (player.pos.z - CASINO.z) ** 2 < CASINO.pad.r ** 2;

export function createCasinoNpcs({ scene, propMat, player }) {
  const rng = mulberry32(777), npcs = [], names = [...NAMES];
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  let ni = 0;
  /** add one person. a = LOCAL anchor {x,z,h}; kind = static | walk | wander */
  function add(roleKey, a, o = {}) {
    if (npcs.length >= CASINO_NPC_CAP) return null;
    const r = CASINO_ROLES[o.costume ?? roleKey] ?? CASINO_ROLES[roleKey], level = o.level ?? 'ground', id = `casino-${npcs.length}`;
    const puppet = new Puppet(r.costume, propMat, npcs.length + 31, { female: r.female });
    const rightItem = o.right === undefined ? r.right : o.right, leftItem = o.left === undefined ? r.left : o.left;
    if (rightItem) puppet.hold(rightItem, 'R', o.opts); if (leftItem) puppet.hold(leftItem, 'L');
    const y = FLOOR[level] + (o.dy ?? 0) + (o.sit ? SIT_DY : 0), w = world({ x: a.x, z: a.z, h: a.h ?? 0 });
    const n = {
      id, role: o.role ?? roleKey, name: o.name ?? names[ni++ % names.length], job: o.job ?? JOB[roleKey] ?? 'Guest', puppet, level, y,
      home: { x: w.x, y, z: w.z, h: w.h }, lx: a.x, lz: a.z, h: a.h ?? 0, x: w.x, z: w.z,
      anim: o.anim ?? r.anim, sit: !!o.sit, state: o.kind ?? 'static', speed: 0, kind: o.kind ?? 'static', route: o.route ?? null, ri: 0, wait: 0, t: rng() * 30, cycle: o.cycle ?? null, near: false,
    };
    puppet.root.visible = false; scene.add(puppet.root); npcs.push(n); return n;
  }
  const seated = (key, s, o = {}) => add(key, s, { sit: true, ...o, level: o.level ?? 'ground' });

  // ---- tables: dealers / croupiers / seated players
  let bj = 0;
  for (const t of TABLES) {
    const first = t.level === 'first';
    if (t.kind === 'blackjack') {
      add('dealer', t.dealer, { level: t.level });
      const pick = first ? (t.id === 'hl-0' ? [] : [0]) : (bj++ % 2 ? [2] : [1, 3]);
      pick.forEach((si, k) => { const c = PLAYERS[(bj + k) % 2 ? 0 : 2]; seated(c, t.seats[si], { level: t.level, anim: 'sitGamble', costume: c }); });
    } else if (t.kind === 'roulette') add('croupier', t.dealer, { level: t.level });
  }
  const pokers = TABLES.filter((t) => t.kind === 'poker');
  add('dealer', pokers[0].dealer, { job: 'Poker Dealer', right: 'cards' });
  seated('crooner', pokers[0].seats[1], { name: 'Lounge Crooner', job: 'Poker Player', anim: 'sitGamble', right: 'chips', left: null });
  seated('gamblerWoman1', pokers[0].seats[3], { anim: 'sitGamble' }); seated('gamblerMan1', pokers[0].seats[4], { anim: 'sitGamble' });
  // high roller: the high-limit table, a drink in hand
  const hl = TABLES.find((t) => t.id === 'hl-0');
  seated('highRoller', hl.seats[2], { level: 'first', name: 'High Roller', job: 'High-limit Guest' });

  // ---- slot machines: every 10th, standing at the machine (even) or on the stool (odd)
  for (let i = 0; i < 12; i++) {
    const m = SLOTS[i * 10 + (i % 3)], k = PLAYERS[(i * 3 + 1) % 4], sd = Math.sign(m.stool.z - m.z);
    if (i % 2) seated(k, m.stool, { anim: 'sitSlot', costume: k, right: null });
    else add(k, { x: m.x, z: m.stool.z - sd * 0.25, h: m.stool.h }, { anim: 'slot', costume: k, right: null });
  }

  // ---- bar
  BAR.bartenders.forEach((b) => add('bartender', b));
  [1, 5, 9, 14, 18, 22].forEach((si, i) => seated(PLAYERS[i % 4], BAR.stools[si], { anim: 'sitDrink', costume: PLAYERS[i % 4], right: 'glass', left: null }));
  // ---- cashier, valet, door
  CASHIER.clerks.forEach((c) => add('cashier', c));
  add('valet', VALET.valetSpot, { job: 'Valet' }); add('valet', VALET.ticketSpot, { job: 'Valet Ticket Desk' });
  const door = ENTRANCES.find((e) => e.id === 'front-C'); add('doorman', { x: door.x + 2.6, z: door.z + 1, h: door.h });
  // ---- walkers
  SECURITY_ROUTES.forEach((route, i) => add('securityGuard', route[0], { kind: 'walk', route, wait: 3 + i }));
  WAITRESS_LOOPS.forEach((w) => add('cocktailWaitress', w.pts[0], { kind: 'walk', route: w.pts, level: w.level, anim: 'tray' }));
  // ---- stage + DJ
  STAGE.dancerSpots.forEach((s, i) => add('showgirl', s, { level: 'first', dy: STAGE.h, anim: ['dance2', 'dance3', 'dance1', 'dance2'][i], cycle: ['dance1', 'dance2', 'dance3'] }));
  add('dj', STAGE.djBooth.spot, { level: 'first' });
  // ---- lounge patrons on sofas
  [1, 5, 7, 10].forEach((si, i) => seated(PLAYERS[(i + 2) % 4], LOUNGE.seats[si], { level: 'first', anim: i % 2 ? 'sitTalk' : 'sitDrink', costume: PLAYERS[(i + 2) % 4], right: 'glass', left: null }));
  // ---- the other three poker tables
  pokers.slice(1).forEach((t, i) => {
    add('dealer', t.dealer, { job: 'Poker Dealer', right: 'cards' });
    [1, 4].forEach((si, k) => { const c = PLAYERS[(i * 2 + k) % 4]; seated(c, t.seats[si], { anim: 'sitGamble', costume: c, job: 'Poker Player' }); });
  });
  // ---- high-limit players
  HIGH_LIMIT.forEach(([id, si], i) => seated(PLAYERS[i + 1], TABLES.find((t) => t.id === id).seats[si], { level: 'first', anim: 'sitGamble', costume: PLAYERS[i + 1], job: 'High-limit Guest' }));
  // ---- restaurant: diners with drinks, a server behind the counter
  DINERS.forEach(([ti, si], i) => { const c = PLAYERS[(i + 1) % 4]; seated(c, RESTAURANT.tables[ti].seats[si], { anim: i % 2 ? 'sitTalk' : 'sitDrink', costume: c, right: 'glass', left: null, job: 'Diner' }); });
  add('bartender', RESTAURANT.server, { role: 'server', job: 'Restaurant Server', anim: 'talk', right: null, left: null });
  // ---- club-goers on the dance floor
  CLUBBERS.forEach(([x, z], i) => { const c = PLAYERS[i]; add(c, { x, z, h: i * 1.7 }, { level: 'first', anim: `dance${1 + (i % 3)}`, cycle: ['dance1', 'dance2', 'dance3'], costume: c, right: null, job: 'Club Guest' }); });
  // ---- wanderers: random walk on the aisle grid, stop and play 20-60 s
  for (let i = 0; i < 4; i++) {
    const c = PLAYERS[i], gx = (i * 2 + 1) % WANDER_X.length, gz = i % WANDER_Z.length;
    const n = add(c, { x: WANDER_X[gx], z: WANDER_Z[gz], h: 0 }, { kind: 'wander', costume: c, right: null, anim: 'walk' }); if (n) { n.gx = gx; n.gz = gz; n.state = 'play'; n.wait = 5 + i * 7; n.anim = 'slot'; }
  }

  // ---- per frame
  const SPEED = 1.3, TURN = 6;
  const rank = new Float64Array(CASINO_NPC_CAP);
  // squared distance used to pick who is drawn (Infinity = never): another floor or too far; those already drawn rank a bit nearer so the edge does not flicker
  const rankOf = (n, px, pz, py) => { if (Math.abs(n.y - py) >= SAME_FLOOR) return Infinity; const d = (n.x - px) ** 2 + (n.z - pz) ** 2; return d >= HIDE * HIDE ? Infinity : n.puppet.root.visible ? d * 0.8 : d; };
  function update(dt) {
    if (!asked && inCasino(player)) { asked = true; loadGlb(SHOWGIRL_URL).then((g) => g && useDancerModel(g)); }
    const on = inCasino(player), px = on ? player.pos.x : 0, pz = on ? player.pos.z : 0, py = on ? (player.pos.y ?? FLOOR.ground) : 0;
    rank.fill(Infinity); if (on) for (let i = 0; i < npcs.length; i++) rank[i] = rankOf(npcs[i], px, pz, py);
    rank.sort(); const cut = rank[MAX_DRAWN - 1];
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      // brain: walkers advance on the local plane whatever the distance (cheap), so loops stay in sync
      if (n.errand) runErrand(n, dt);
      else if (n.kind !== 'static') {
        if (n.wait > 0) { n.wait -= dt; n.speed = 0; if (n.kind === 'walk') n.h += 0.6 * Math.sin(n.wait * 1.7) * dt; if (n.wait <= 0 && n.kind === 'wander') { n.state = 'walk'; n.anim = 'walk'; } }
        if (n.wait <= 0) {
          let tx, tz;
          if (n.kind === 'walk') { const p = n.route[n.ri]; tx = p.x; tz = p.z; }
          else { if (n.tx === undefined || n.state === 'pick') { const opts = []; if (n.gx > 0) opts.push(0); if (n.gx < WANDER_X.length - 1) opts.push(1); if (n.gz > 0) opts.push(2); if (n.gz < WANDER_Z.length - 1) opts.push(3); const o = opts[Math.floor(rng() * opts.length)]; if (o === 0) n.gx--; else if (o === 1) n.gx++; else if (o === 2) n.gz--; else n.gz++; n.tx = WANDER_X[n.gx]; n.tz = WANDER_Z[n.gz]; n.state = 'walk'; } tx = n.tx; tz = n.tz; }
          const dx = tx - n.lx, dz = tz - n.lz, d = Math.hypot(dx, dz);
          if (d < 0.01) {                                                                    // reach the point exactly: cutting a corner clips fixtures
            n.speed = 0;
            if (n.kind === 'walk') { const stop = n.route[n.ri].stop; n.ri = (n.ri + 1) % n.route.length; if (stop) n.wait = n.role === 'securityGuard' ? 3 : 1.5 + rng() * 2; }
            else { n.tx = undefined; n.wait = 20 + rng() * 40; n.state = 'play'; n.anim = 'slot'; }
          } else {
            const s = Math.min(SPEED * dt, d), want = Math.atan2(dx, dz), dh = wrap(want - n.h);
            n.h += Math.max(-TURN * dt, Math.min(TURN * dt, dh));
            if (Math.abs(dh) < 1) { n.lx += (dx / d) * s; n.lz += (dz / d) * s; n.speed = SPEED; } else n.speed = 0;   // turn on the spot before a sharp corner
            if (n.kind === 'wander') n.anim = 'walk';
          }
        }
        n.x = CASINO.x - n.lz; n.z = CASINO.z + n.lx;
      }
      const r = on ? rankOf(n, px, pz, py) : Infinity, vis = r < Infinity && (r <= cut || !!n.errand);   // (a dancer or waitress serving you is always drawn)
      n.puppet.root.visible = vis;
      n.puppet.setMode?.(n.errand ? 'private' : 'stage');                                     // (only the GLB showgirls have it)
      if (!vis) { n.near = false; if (n.puppet.setMode && !n.placed) { n.puppet.place(n.x, n.y, n.z, n.h + CASINO.h); n.placed = true; } continue; }
      const near = (n.x - px) ** 2 + (n.z - pz) ** 2 < NEAR * NEAR;
      if (near || n.puppet.moving) {                                                          // (a teleport fade must finish wherever the player is)
        if (n.cycle && (n.t -= dt) <= 0) { n.t = 25 + (i % 5) * 4; n.anim = n.cycle[(n.cycle.indexOf(n.anim) + 1) % n.cycle.length]; }
        n.puppet.animate(dt, n.kind === 'walk' && n.role === 'securityGuard' ? (n.speed > 0 ? 'walk' : 'idle') : n.anim, n.speed, n.sit);
      }
      if (n.kind !== 'static' || !n.placed) { n.puppet.place(n.x, n.y, n.z, n.h + CASINO.h); n.placed = true; }
      n.near = near;
    }
  }
  // ---- services: a showgirl to a private booth, a waitress to a seat
  const dancers = npcs.filter((n) => n.role === 'showgirl');
  const KEEP = ['lx', 'lz', 'h', 'x', 'z', 'y', 'level', 'anim', 'cycle', 'speed', 't'];
  const keep = (n) => Object.fromEntries(KEEP.map((k) => [k, n[k]]));
  const restore = (n) => { Object.assign(n, n.errand.saved); n.errand = null; n.placed = false; };
  let waitress = null, asked = false;
  /** the loaded showgirl .glb replaces the puppet bodies; a dancer keeps her puppet when the file does not fit */
  function useDancerModel(gltf) {
    if (!npcs.length) return;                                                                 // disposed while loading
    dancers.forEach((n, index) => {
      let body; try { body = new GlbDancer(gltf, { index, set: n.errand ? 'private' : 'stage' }); } catch (e) { console.warn('showgirl body unavailable:', e.message); return; }
      body.root.visible = false; scene.remove(n.puppet.root); n.puppet.root.traverse?.((o) => { o.geometry?.dispose?.(); }); scene.add(body.root);
      n.puppet = body; n.placed = false;
    });
  }
  function sendDancer(i, boothId) {
    const n = dancers[i], b = BOOTHS.find((q) => q.id === boothId);
    if (!n || !b || dancers.some((d) => d.errand)) return false;
    n.errand = { saved: keep(n) };
    const w = world(b.dancer);
    Object.assign(n, { lx: b.dancer.x, lz: b.dancer.z, h: b.dancer.h, x: w.x, z: w.z, y: FLOOR[b.level], level: b.level, anim: 'dance2', cycle: ['dance2', 'dance3'], t: 8, placed: false });
    return true;
  }
  const returnDancer = () => { for (const n of dancers) if (n.errand) restore(n); };
  /** she appears a few metres back along a clear route and walks it to 0.9 m behind / beside the seat */
  function sendWaitress(pos, from) {
    const n = !waitress && npcs.find((q) => q.role === 'cocktailWaitress'); if (!n) return false;
    const spot = (d) => local(pos.x + Math.sin(from) * d, pos.z + Math.cos(from) * d), end = spot(0.9), out = spot(4);
    const level = Object.keys(FLOOR).reduce((p, q) => (Math.abs(FLOOR[q] - pos.y) < Math.abs(FLOOR[p] - pos.y) ? q : p));
    const pts = findPath(level, out, end);
    if (!OBSTACLES[level] || !blocked(level, out.x, out.z)) pts.unshift(out);
    let i = pts.length - 1, left = SERVE_BACK, a = pts[i];
    while (i > 0 && left > 0) { const q = pts[--i], d = Math.hypot(q.x - a.x, q.z - a.z), k = d > left ? left / d : 1; a = { x: a.x + (q.x - a.x) * k, z: a.z + (q.z - a.z) * k }; left -= d; }
    const path = pts.slice(left < 0 ? i + 1 : i);
    n.errand = { saved: keep(n), path, face: local(pos.x, pos.z), arrived: false };
    const w = world(a), next = path[0] ?? end;
    Object.assign(n, { lx: a.x, lz: a.z, h: Math.atan2(next.x - a.x, next.z - a.z), x: w.x, z: w.z, y: FLOOR[level], level, anim: 'tray', placed: false });
    waitress = n; return true;
  }
  const releaseWaitress = () => { if (waitress) restore(waitress); waitress = null; };
  function runErrand(n, dt) {
    const e = n.errand; if (!e.path) return;                                                  // (a dancer's errand: she stays put)
    let s = SPEED * dt; n.speed = 0;
    while (s > 1e-9 && e.path.length) {
      const p = e.path[0], dx = p.x - n.lx, dz = p.z - n.lz, d = Math.hypot(dx, dz);
      if (d > 1e-6) { const k = Math.min(s, d) / d; n.lx += dx * k; n.lz += dz * k; n.h = Math.atan2(dx, dz); n.speed = SPEED; }
      if (d <= s) e.path.shift();
      s -= d;
    }
    if (!n.speed) { e.arrived = true; n.h = Math.atan2(e.face.x - n.lx, e.face.z - n.lz); }
    n.x = CASINO.x - n.lz; n.z = CASINO.z + n.lx; n.placed = false;
  }

  return {
    npcs, update, dancers, useDancerModel, sendDancer, returnDancer, sendWaitress, releaseWaitress,
    waitressArrived: () => !!waitress?.errand?.arrived,
    dispose() { for (const n of npcs) { scene.remove(n.puppet.root); if (n.puppet.dispose) n.puppet.dispose(); else n.puppet.root.traverse?.((o) => { o.geometry?.dispose?.(); }); } npcs.length = 0; },
  };
}
