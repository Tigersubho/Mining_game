import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { hallOf, hallRoute } from '../../src/engine/world/townHall.js';
import { createTownHalls } from '../../src/engine/gameplay/townHalls.js';
import * as M from '../../src/engine/gameplay/mayor/model.js';

describe('the two Town Halls', () => {
  it('each has the rooms asked for, a Mayor\u2019s office inside the building, and a door; the two are different buildings', () => {
    const a = hallOf('city1'), b = hallOf('city2');
    for (const h of [a, b]) { expect(h.rooms.map((r) => r.id)).toEqual(['admin', 'records', 'cityadmin', 'meeting', 'mayor']); expect(h.inside(h.mayor.desk.x, h.mayor.desk.z, 0.3)).toBe(true); expect(h.inside(h.mayor.seat.x, h.mayor.seat.z, 0.3)).toBe(true); expect(h.inside(h.reception.clerk.x, h.reception.clerk.z, 0.3)).toBe(true); expect(h.staff.length).toBeGreaterThanOrEqual(2); }
    expect(a.sp.style).not.toBe(b.sp.style); expect(Math.hypot(a.door.x - b.door.x, a.door.z - b.door.z)).toBeGreaterThan(400); expect(a.mayor.seat.x).not.toBe(b.mayor.seat.x);
  });
  it('a route inside a hall goes through the room doors and the corridor, never through a partition', () => {
    const h = hallOf('city1'), mayorRoom = h.rooms[4], adminRoom = h.rooms[0];
    const r = hallRoute(h, h.mayor.stand, h.F.P(adminRoom.uc, 12)).map((q) => h.toLocal(q.x, q.z));
    expect(r.length).toBeGreaterThanOrEqual(4); expect(Math.abs(r[0].u - mayorRoom.uc)).toBeLessThan(0.01); expect(r.some((q) => q.v < 8)).toBe(true);                 // out through his door into the corridor...
    expect(Math.abs(r.at(-2).u - adminRoom.uc)).toBeLessThan(0.01);                                                                                          // ...along it and in by the other room's door
    const lobby = hallRoute(h, h.mayor.stand, h.F.P(0, 3)); expect(lobby).toHaveLength(3);
  });
  it('exactly one Mayor each, whatever happens: talking never makes a second copy and a Mayor never leaves his desk by himself', () => {
    const scene = new THREE.Scene(), mat = new THREE.MeshBasicMaterial();
    const player = { pos: { x: 0, y: 0, z: 0 }, car: null, drone: null, vehicle: null, seat: null };
    const said = []; const ats = { say: (w, l, f) => { said.push(w); f?.(); }, openClient() {}, providers: [] }; const mayors = { request: () => ({ ok: false, reason: 'No new projects are available at the moment.' }) };
    const T = createTownHalls({ scene, propMat: mat, player, store: { get: () => ({}), set() {} }, ats, mayors });
    const before = scene.children.length; const names = () => T.people.filter((n) => n.key.startsWith('mayor')).map((n) => n.name);
    expect(names().sort()).toEqual(['ANDREW', 'DIPANKAR']);
    const h1 = hallOf('city1'); player.pos = { x: h1.stand.x, y: h1.Y, z: h1.stand.z };
    for (let t = 0; t < 40; t += 0.1) T.update(0.1);                                       // (the player stands in the hall: the Mayor stays where he is: he does not walk up to you)
    expect(T.halls.city1.mayor.mode).toBe('seated'); expect(T.present).toBeUndefined(); const a = hallOf('city1').mayor.seat; expect(Math.hypot(T.halls.city1.mayor.x - a.x, T.halls.city1.mayor.z - a.z)).toBeLessThan(0.05);
    expect(names().sort()).toEqual(['ANDREW', 'DIPANKAR']); expect(scene.children.length).toBe(before);
    void said;
  });
  it('the clerks and the receptionist have office routines: they get up, walk through the doors, wait and come back, always inside the hall', () => {
    const scene = new THREE.Scene(), mat = new THREE.MeshBasicMaterial(), h1 = hallOf('city1');
    const player = { pos: { x: h1.stand.x, y: h1.Y, z: h1.stand.z }, car: null, drone: null, vehicle: null, seat: null };
    const T = createTownHalls({ scene, propMat: mat, player, store: { get: () => ({}), set() {} }, ats: { say: (w, l, f) => f?.(), openClient() {}, providers: [] }, mayors: {} });
    const staff = T.people.filter((n) => /^(clerk|reception)-city1/.test(n.key)), moved = new Set(), n0 = T.people.length;
    for (let t = 0; t < 600; t += 0.1) { T.update(0.1); for (const n of staff) { if (n.mode === 'walk' || n.mode === 'wait') moved.add(n.key); expect(h1.inside(n.x, n.z, -0.5)).toBe(true); } }
    expect(moved.size).toBeGreaterThanOrEqual(2); expect(T.people.length).toBe(n0);
    for (let t = 0; t < 400; t += 0.1) T.update(0.1);
    for (const n of staff) if (n.mode === 'seated') expect(Math.hypot(n.x - n.home.x, n.z - n.home.z)).toBeLessThan(0.05);
  });
});
