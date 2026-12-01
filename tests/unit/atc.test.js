import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { spell, hdg, windAt, windText, candidates, composeMessage, nextDelay, createClock, tickClock, atAirport, radioGain, createAtc, chooseVoice, ATC } from '../../src/engine/gameplay/atc.js';
import { makeRoutes, stateAt, STANDS, RWY } from '../../src/engine/world/map2Flights.js';
import { height2, MAP2 } from '../../src/engine/world/map2Terrain.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const base = (over = {}) => ({ time: 100, wind: { dir: 270, kt: 8 }, dep: '27', arr: '09', flights: [], player: { onFoot: true }, ...over });
const fl = (ph, extra = {}) => ({ spoken: 'Airliner one-zero-one', kind: 'airliner', standN: 5, ph, segT: 3, segDur: 10, x: 0, z: 0, y: 0, ...extra });

describe('ATC words', () => {
  it('spells digits like a radio operator', () => {
    expect(spell('27')).toBe('two-seven'); expect(spell(101)).toBe('one-zero-one'); expect(spell('09', true)).toBe('zero-niner'); expect(hdg(270)).toBe('two-seven-zero');
  });
  it('the wind stays plausible', () => { for (let t = 0; t < 5000; t += 37) { const w = windAt(t); expect(w.kt).toBeGreaterThanOrEqual(2); expect(w.kt).toBeLessThanOrEqual(11); expect(w.dir).toBeGreaterThan(230); expect(w.dir).toBeLessThan(310); } expect(windText({ dir: 270, kt: 8 })).toBe('wind two-seven-zero at eight knots'); });
});

describe('ATC messages follow what is happening', () => {
  it('clears the airliner for take-off at the holding point, with the wind', () => {
    const want = 'Airliner one-zero-one, cleared for take-off runway two-seven, wind two-seven-zero at eight knots.';
    expect(candidates(base({ flights: [fl('ready')] })).some((c) => c.text === want)).toBe(true);
    let hits = 0; for (let i = 0; i < 100; i++) if (composeMessage(base({ flights: [fl('ready')] }), () => (i + 0.5) / 100).text === want) hits++;
    expect(hits).toBeGreaterThan(15);
  });
  it('tells the jet to hold short while another aircraft is landing', () => {
    const c = candidates(base({ flights: [fl('final', { spoken: 'Private jet Delta-Kilo', kind: 'jet', y: 30 }), fl('hold', { spoken: 'Airliner one-zero-one' })] }));
    expect(c.some((q) => q.text === 'Airliner one-zero-one, hold short, landing traffic.')).toBe(true);
    expect(candidates(base({ flights: [fl('hold')] })).some((q) => /hold short/.test(q.text))).toBe(false);
  });
  it('talks to the cargo helicopter the player flies', () => {
    const c = candidates(base({ player: { aircraft: 'cargoheli', airborne: false } }));
    expect(c.some((q) => q.text === 'Cargo helicopter, you are cleared to lift from stand three, remain below the circuit height.')).toBe(true);
  });
  it('has something to say when nothing flies, never repeats the same key twice in a row', () => {
    const rng = seq(0.1, 0.5, 0.9, 0.3), a = composeMessage(base(), rng), b = composeMessage(base(), rng, a.key);
    expect(a.text.length).toBeGreaterThan(10); expect(b.key).not.toBe(a.key);
  });
  it('every phase of the real routes gives a sensible message', () => {
    const routes = makeRoutes(), o = {};
    for (const r of routes) for (let t = 0; t < r.cycle; t += 5) {
      stateAt(r, t - r.t0, o);
      const c = candidates(base({ flights: [{ ...o, spoken: r.spoken, kind: r.kind, standN: r.standN }] }));
      expect(c.length).toBeGreaterThan(3); for (const q of c) { expect(q.text).not.toMatch(/undefined|NaN|\[object/); expect(q.w).toBeGreaterThan(0); }
    }
  });
});

describe('ATC scheduling and range', () => {
  it('a message comes every 20-45 s while the player is at the airport', () => {
    expect(nextDelay(() => 0)).toBe(20); expect(nextDelay(() => 1)).toBe(45); const f = nextDelay(() => 0.5, true); expect(f).toBeGreaterThanOrEqual(ATC.firstMin); expect(f).toBeLessThanOrEqual(ATC.firstMax);
    const c = createClock(seq(0.5, 0.2, 0.9)); let n = 0, last = 0; const gaps = [];
    for (let t = 0; t < 400; t += 0.5) if (tickClock(c, 0.5, true)) { n++; gaps.push(t - last); last = t; }
    expect(n).toBeGreaterThanOrEqual(8); expect(n).toBeLessThanOrEqual(15); for (const g of gaps.slice(1)) { expect(g).toBeGreaterThanOrEqual(19.5); expect(g).toBeLessThanOrEqual(45.5); }
  });
  it('the clock stands still (and resets) while the player is away', () => {
    const c = createClock(seq(0.5)); for (let i = 0; i < 100; i++) expect(tickClock(c, 1, false)).toBe(false);
    expect(c.wait).toBeGreaterThan(0); let first = -1; for (let i = 0; i < 40 && first < 0; i++) if (tickClock(c, 1, true)) first = i; expect(first).toBeGreaterThan(4); expect(first).toBeLessThan(16);
  });
  it('is heard within ~600 m of the airbase, with a little hysteresis, quieter at the edge', () => {
    expect(atAirport(100, 0, 0, 0, false)).toBe(true); expect(atAirport(620, 0, 0, 0, false)).toBe(false); expect(atAirport(620, 0, 0, 0, true)).toBe(true); expect(atAirport(700, 0, 0, 0, true)).toBe(false);
    expect(radioGain(0)).toBe(1); expect(radioGain(600)).toBeLessThan(0.5);
  });
  it('prefers an English voice', () => { expect(chooseVoice([{ name: 'Anna', lang: 'de-DE' }, { name: 'Microsoft David', lang: 'en-US' }]).name).toBe('Microsoft David'); expect(chooseVoice([])).toBe(null); });
});

describe('the ATC voice (with a fake speech engine)', () => {
  const rig = (pos, extra = {}) => {
    const said = []; let cancels = 0, hidden = false, visible = true;
    const synth = { speak: (u) => { said.push(u); }, cancel: () => { cancels++; }, getVoices: () => [{ name: 'Test Voice', lang: 'en-GB' }] };
    class U { constructor(t) { this.text = t; } }
    const player = { pos: { x: pos[0], y: 60, z: pos[1] }, car: null, ...extra };
    const atc = createAtc({ centre: { x: 20000, z: 700 }, active: () => visible, game: { player, store: { get: () => ({ settings: { audio: { master: 1, effects: 1 } } }) } }, flights: () => [fl('ready')], time: () => 100, rng: seq(0.5, 0.99), env: { synth, Utterance: U, AudioContext: null, hidden: () => hidden } });
    return { atc, said, player, setHidden: (v) => { hidden = v; }, setVisible: (v) => { visible = v; }, cancels: () => cancels };
  };
  it('speaks near the airport, in a low clipped fast voice', () => {
    const r = rig([20000, 700]); let t = 0; while (!r.said.length && t < 60) { r.atc.update(0.5); t += 0.5; }
    expect(r.said.length).toBe(1); const u = r.said[0]; expect(u.pitch).toBeLessThan(0.7); expect(u.rate).toBeGreaterThan(1.05); expect(u.volume).toBeGreaterThan(0.5); expect(u.voice.name).toBe('Test Voice');
  });
  it('stays silent when the player is far away or Map 2 is hidden, and cancels speech when they leave', () => {
    const far = rig([20000, 2500]); for (let i = 0; i < 400; i++) far.atc.update(0.5); expect(far.said.length).toBe(0);
    const r = rig([20000, 700]); r.setVisible(false); for (let i = 0; i < 400; i++) r.atc.update(0.5); expect(r.said.length).toBe(0);
    r.setVisible(true); let t = 0; while (!r.said.length && t < 60) { r.atc.update(0.5); t += 0.5; } expect(r.said.length).toBe(1);
    const c0 = r.cancels(); r.player.pos.z = 3000; r.atc.update(0.5); expect(r.cancels()).toBeGreaterThan(c0);
  });
  it('cancels when the tab is hidden', () => {
    const r = rig([20000, 700]); let t = 0; while (!r.said.length && t < 60) { r.atc.update(0.5); t += 0.5; } const c0 = r.cancels(); r.setHidden(true); r.atc.update(0.5); expect(r.cancels()).toBeGreaterThan(c0);
  });
  it('does nothing (and does not throw) without a speech engine', () => {
    const atc = createAtc({ centre: { x: 0, z: 0 }, game: { player: { pos: { x: 0, y: 0, z: 0 } } }, env: { synth: null, Utterance: null, AudioContext: null, hidden: () => false } });
    for (let i = 0; i < 200; i++) atc.update(0.5); atc.dispose();
  });
});

describe('the scripted flights', () => {
  const routes = makeRoutes(), o1 = {}, o2 = {}, L = (x, z) => height2(MAP2.cx + x, MAP2.cz + z);
  it('both aircraft start and end every cycle parked at their stand, heading to the taxiway', () => {
    for (const r of routes) { const a = stateAt(r, -r.t0, {}), b = stateAt(r, r.cycle - r.t0 - 0.01, {}); expect(Math.hypot(a.x - r.stand.x, a.z - r.stand.z)).toBeLessThan(0.5); expect(Math.hypot(b.x - r.stand.x, b.z - r.stand.z)).toBeLessThan(0.5); expect(Math.abs(Math.cos(b.h) + 1)).toBeLessThan(0.05); }
    expect(STANDS.filter((s) => s.kind === 'plane2' || s.kind === 'plane6' || s.kind === 'cargoheli').map((s) => s.n)).toEqual([1, 2, 3]);
  });
  it('the path is continuous (no teleporting), stays inside the map, banks in turns, flies over the terrain', () => {
    for (const r of routes) {
      let prev = null, maxJ = 0, minClr = 1e9, bank = 0, maxV = 0, climbed = 0;
      for (let t = 0; t < r.cycle; t += 0.25) {
        const s = stateAt(r, t - r.t0, o1); if (prev) maxJ = Math.max(maxJ, Math.hypot(s.x - prev.x, s.z - prev.z, s.y - prev.y)); prev = { x: s.x, z: s.z, y: s.y };
        expect(Math.abs(s.x)).toBeLessThan(2200); expect(Math.abs(s.z)).toBeLessThan(2200); maxV = Math.max(maxV, Math.abs(s.v)); climbed = Math.max(climbed, s.y);
        if (s.y > 30) { minClr = Math.min(minClr, MAP2.baseY + s.y - L(s.x, s.z)); bank = Math.max(bank, Math.abs(Math.atan((s.v * s.v * s.k) / 9.81))); }
      }
      expect(maxJ).toBeLessThan(maxV * 0.25 + 1); expect(minClr).toBeGreaterThan(25); expect(bank).toBeGreaterThan(0.3); expect(bank).toBeLessThan(0.78); expect(climbed).toBeGreaterThan(200); expect(climbed).toBeLessThan(350);
    }
    expect(Math.max(...[0, 1].map((i) => { let m = 0; for (let t = 0; t < 600; t += 1) m = Math.max(m, Math.abs(stateAt(routes[i], t - routes[i].t0, o1).v)); return m; }))).toBeGreaterThan(100 / 1);
  });
  it('speeds: the airliner cruises about 3.2x and the jet about 3.5-4x the helicopter (27.8 m/s)', () => {
    const top = (r) => { let m = 0; for (let t = 0; t < r.cycle; t += 1) m = Math.max(m, Math.abs(stateAt(r, t - r.t0, o1).v)); return m; };
    expect(top(routes[0]) / 27.8).toBeGreaterThan(3.0); expect(top(routes[0]) / 27.8).toBeLessThan(3.4); expect(top(routes[1]) / 27.8).toBeGreaterThan(3.4); expect(top(routes[1]) / 27.8).toBeLessThan(4.1);
  });
  it('one is on the ground while the other flies; never both on the runway; never close', () => {
    let both = 0, rw = 0, minAir = 1e9, minGround = 1e9;
    const onRwy = (s) => ['lineup', 'ready', 'takeoff', 'final', 'rollout'].includes(s.ph);
    for (let t = 0; t < 1800; t += 0.5) {
      const a = stateAt(routes[0], t, o1), b = stateAt(routes[1], t, o2);
      if (a.y > 5 && b.y > 5) both++; if (onRwy(a) && onRwy(b)) rw++;
      const d = Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y); if (a.y > 5 && b.y > 5) minAir = Math.min(minAir, d); else if (a.y < 5 && b.y < 5) minGround = Math.min(minGround, Math.hypot(a.x - b.x, a.z - b.z));
    }
    expect(both).toBe(0); expect(rw).toBe(0); expect(minGround).toBeGreaterThan(60);
  });
  it('the cycle visits every phase in order', () => {
    for (const r of routes) expect(r.segs.map((s) => s.ph)).toEqual(['pushback', 'taxi-out', 'hold', 'lineup', 'ready', 'takeoff', 'climb', 'final', 'rollout', 'taxi-in', 'stand']);
    const seen = new Set(); for (let t = 0; t < 600; t += 1) seen.add(stateAt(routes[0], t, o1).ph); for (const p of ['cruise', 'approach', 'climb', 'final']) expect(seen.has(p)).toBe(true);
    expect(RWY.z).toBe(640);
  });
});

describe('the airbase builds and runs (fake build context)', () => {
  it('builds, parks the flyable aircraft by spawnStatic, and updates for a while without errors', async () => {
    const { addAirbase } = await import('../../src/engine/world/map2Airbase.js');
    const { Batch } = await import('../../src/engine/world/batch.js');
    const calls = [], boxes = [], root = new THREE.Group(); root.visible = true;
    const ctx = { scene: root, col: { addBox: (...a) => boxes.push(a), addCircle: (...a) => boxes.push(a) }, propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), glow: new Batch(), updaters: [], game: { fleet: { spawnStatic: (k, x, z, h) => { calls.push([k, x, z, h]); return { kind: k }; }, vehicles: [] } } };
    addAirbase(ctx);
    expect(calls.map((c) => c[0])).toEqual(['plane2', 'plane6', 'cargoheli']);
    for (const c of calls) { expect(c[1]).toBeGreaterThan(MAP2.cx - 400); expect(c[1]).toBeLessThan(MAP2.cx + 400); expect(c[3]).toBeCloseTo(Math.PI, 5); }
    expect(boxes.length).toBeGreaterThan(15); expect(ctx.updaters.length).toBeGreaterThan(8);
    let tris = 0; root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    expect(tris).toBeLessThan(250000);
    for (let i = 0; i < 4000; i++) for (const u of ctx.updaters) u(0.25, i * 0.25);
    root.visible = false; const before = ctx.airbase.clock.t; for (const u of ctx.updaters) u(0.25, 0); expect(ctx.airbase.clock.t).toBe(before);
    root.traverse((o) => { if (o.isMesh && o.position) { expect(Number.isFinite(o.position.x + o.position.y + o.position.z)).toBe(true); } });
  }, 60000);
});

describe('parked aircraft are solid, and the runway overlay sits on the pad', () => {
  const mkCtx = async () => {
    const { addAirbase } = await import('../../src/engine/world/map2Airbase.js'), { Batch } = await import('../../src/engine/world/batch.js'), { SPECS } = await import('../../src/engine/agents/drive.js');
    const live = new Set(), added = [], root = new THREE.Group(); root.visible = true; let n = 0;
    const col = { addBox: (...a) => { const h = { id: ++n, a }; live.add(h); added.push(h); return h; }, addCircle: (...a) => { const h = { id: ++n, a }; live.add(h); return h; }, remove: (h) => { live.delete(h); } };
    const vehicles = [], fleet = { vehicles, spawnStatic: (kind, x, z, h) => { const v = { kind, spec: SPECS[kind], x, z, y: MAP2.baseY, h, mode: 'parked', speed: 0, air: false, mesh: new THREE.Group() }; root.add(v.mesh); vehicles.push(v); return v; },
      board: (v) => { v.mode = 'driven'; v.onBoard?.(v); }, release: (v) => { v.mode = 'parked'; v.onRelease?.(v); } };
    const player = { pos: { x: MAP2.cx - 150, z: MAP2.cz + 780, y: 60 } };
    const ctx = { scene: root, col, propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), glow: new Batch(), updaters: [], game: { fleet, player } };
    addAirbase(ctx); const tick = (t = 0.25, k = 1) => { for (let i = 0; i < k; i++) for (const u of ctx.updaters) u(t, i * t); };
    const solidOf = (v) => (ctx.parkedAircraft.solid.get(v)?.hs ?? []).filter((h) => live.has(h));
    return { ctx, fleet, vehicles, player, tick, live, solidOf, root };
  };
  it('each of the three parked aircraft has a collider round its place; boarding removes it, parking again puts it back where it was left', async () => {
    const { fleet, vehicles, tick, solidOf, live } = await mkCtx(); tick(0.25, 2);
    expect(vehicles.map((v) => v.kind)).toEqual(['plane2', 'plane6', 'cargoheli']);
    for (const v of vehicles) { const hs = solidOf(v); expect(hs.length, v.kind).toBeGreaterThanOrEqual(1); for (const h of hs) { expect(Math.hypot(h.a[0] - v.x, h.a[1] - v.z)).toBeLessThan(2); expect(h.a[6] - h.a[5], 'tall enough to stop a person').toBeGreaterThan(2.5); } }
    const v = vehicles[1], n0 = live.size; fleet.board(v); expect(solidOf(v)).toHaveLength(0); expect(live.size).toBeLessThan(n0);
    tick(0.25, 2); expect(solidOf(v)).toHaveLength(0);                                                  // (still boarded: no collider)
    v.x += 40; v.z -= 15; v.h = 1.0; fleet.release(v); tick(0.25, 2);                                  // (left somewhere else, stopped)
    const hs = solidOf(v); expect(hs.length).toBeGreaterThanOrEqual(1); expect(Math.hypot(hs[0].a[0] - v.x, hs[0].a[1] - v.z)).toBeLessThan(2); expect(hs[0].a[4]).toBeCloseTo(-1.0, 6);
    const was = live.size; tick(0.25, 8); expect(live.size).toBe(was);                                  // (no colliders pile up)
  });
  it('a flying or moving aircraft has none, and one that is left more than 200 m away is removed together with its collider', async () => {
    const { fleet, vehicles, player, tick, solidOf, ctx } = await mkCtx(); tick(0.25, 2);
    const v = vehicles[0]; fleet.board(v); v.air = true; v.mode = 'parked'; tick(0.25, 2); expect(solidOf(v)).toHaveLength(0);   // (in the air)
    v.air = false; v.speed = 5; tick(0.25, 2); expect(solidOf(v)).toHaveLength(0);                                              // (still rolling)
    v.speed = 0; v.x += 60; tick(0.25, 45); expect(solidOf(v).length).toBeGreaterThanOrEqual(1);
    expect(vehicles.length).toBeGreaterThanOrEqual(4);                                                                          // (a fresh one came to the stand)
    const handles = ctx.parkedAircraft.solid.get(v).hs; expect(handles.length).toBeGreaterThan(0);
    player.pos.x = v.x + 500; tick(0.25, 6);
    expect(vehicles).not.toContain(v); expect(ctx.parkedAircraft.solid.has(v)).toBe(false);
  });
  it('no collider is closed round the player who is standing at the aircraft', async () => {
    const { vehicles, player, tick, solidOf, fleet } = await mkCtx(); tick(0.25, 2); const v = vehicles[0]; fleet.board(v); v.x += 30;
    player.pos.x = v.x + 2; player.pos.z = v.z; fleet.release(v); tick(0.25, 2); expect(solidOf(v)).toHaveLength(0);
    player.pos.x = v.x + 40; tick(0.25, 2); expect(solidOf(v).length).toBeGreaterThanOrEqual(1);
  });
  it('the paving and markings of the airbase lie 0.05 - 0.25 m above the pad (the runway overlay at 0.11 m, the markings at 0.17 m): never under it, never floating', async () => {
    const { root } = await mkCtx(); let lo = 1e9, hi = -1e9, seen = false;
    root.traverse((o) => { if (o.isMesh && o.material?.polygonOffset && o.material.vertexColors && o.geometry.attributes.position.count > 100) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); } seen = true; } });
    expect(seen).toBe(true); expect(lo - MAP2.baseY).toBeGreaterThanOrEqual(0.05); expect(hi - MAP2.baseY).toBeLessThanOrEqual(0.25);
  });
  it('the airbase publishes the people the Map 2 vehicles stop for (fleet.map2Walkers), only while the airbase is shown', async () => {
    const { fleet, root, tick } = await mkCtx(); tick(0.25, 4);
    const w = fleet.map2Walkers(); expect(w.length).toBeGreaterThanOrEqual(4);
    for (const q of w) { expect(Number.isFinite(q.brain.x + q.brain.z + q.y)).toBe(true); expect(q.brain.visible).toBe(true); expect(q.puppet.root).toBeTruthy(); expect(Math.abs(q.brain.x - MAP2.cx)).toBeLessThan(800); }
    root.visible = false; expect(fleet.map2Walkers()).toEqual([]);
  });
});
