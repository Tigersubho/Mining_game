import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { createBar, SIPS, SIP_S } from '../../src/engine/gameplay/casino/bar.js';
import { createDance, ARRIVE_S, TIERS } from '../../src/engine/gameplay/casino/dance.js';
import { createValet, VALET_KEY, VALET_FEE, FADE_S, PICKUP } from '../../src/engine/gameplay/casino/valet.js';
import { makePurse } from '../../src/engine/gameplay/casino/chips.js';
import { createCasinoNpcs } from '../../src/engine/agents/casinoNpcs.js';
import { VALET, FLOOR, BOOTHS, at, world } from '../../src/engine/world/casinoLayout.js';

const purseOf = (chips) => makePurse({ debit: () => true, credit() {} }, { v: 1, chips });
const mkPlayer = (pos = { x: 0, y: 0, z: 0 }) => ({ pos, vx: 0, vz: 0, seat: null, car: null, char: { drink: vi.fn() } });
const mkNpcs = (player) => createCasinoNpcs({ scene: new THREE.Scene(), propMat: new THREE.MeshStandardMaterial({ vertexColors: true }), player });

describe('bar', () => {
  it('debits, plays the drink animation, empties; refuses without chips', () => {
    const purse = purseOf(20), player = mkPlayer(), bar = createBar({ purse, player });
    expect(bar.buy('champagne')).toBe(false); expect(purse.chips).toBe(20); expect(player.char.drink).not.toHaveBeenCalled();
    expect(bar.buy('beer')).toBe(true); expect(purse.chips).toBe(5); expect(player.char.drink).toHaveBeenLastCalledWith(true, 'mug');
    bar.update(SIPS * SIP_S + 0.1); expect(player.char.drink).toHaveBeenLastCalledWith(false); expect(bar.view().holding).toBe(null);
  });
  it('at a table the waitress walks it over; walking stops the drink', () => {
    const w = at(0, -20), player = mkPlayer({ x: w.x, y: FLOOR.ground, z: w.z }), npcs = mkNpcs(player);
    const bar = createBar({ purse: purseOf(100), player, npcs });
    player.seat = { game: 'blackjack', h: 0 };
    bar.buy('water'); expect(player.char.drink).not.toHaveBeenCalled();
    for (let i = 0; i < 200 && !player.char.drink.mock.calls.length; i++) { npcs.update(0.05); bar.update(0.05); }
    expect(player.char.drink).toHaveBeenCalledWith(true, 'glass'); expect(npcs.waitressArrived()).toBe(false);
    player.vx = 2; bar.update(0.05); expect(player.char.drink).toHaveBeenLastCalledWith(false);
  });
});

describe('dance', () => {
  const setup = () => {
    const player = mkPlayer(), npcs = mkNpcs(player), purse = purseOf(1000);
    return { player, npcs, purse, d: createDance({ purse, player, npcs }), seat: { game: 'booth', ref: 'booth-2' } };
  };
  it('idle -> booked -> dancing -> done -> idle, she goes to the booth and back', () => {
    const { player, npcs, purse, d, seat } = setup(), n = npcs.dancers[1], home = { x: n.x, y: n.y };
    expect(d.book(1, 'short')).toBe(false);
    player.seat = seat; expect(d.book(1, 'short')).toBe(true); expect(d.view().state).toBe('booked'); expect(purse.chips).toBe(900);
    d.update(ARRIVE_S); expect(d.view().state).toBe('dancing'); expect(n.x).toBeCloseTo(world(BOOTHS[2].dancer).x); expect(n.y).toBe(FLOOR.first);
    expect(d.tip(20)).toBe(true);
    d.update(TIERS[0].secs); expect(d.view().state).toBe('done'); expect(n.x).toBe(home.x); expect(n.y).toBe(home.y);
    expect(d.finish()).toBe(true); expect(d.view().state).toBe('idle'); expect(purse.chips).toBe(880);
  });
  it('refund only before the show starts; short of chips is refused', () => {
    const { player, purse, d, seat } = setup();
    player.seat = seat; d.book(0, 'vip'); player.seat = null; d.update(0.1); expect(purse.chips).toBe(1000);
    player.seat = seat; d.book(0, 'vip'); d.update(ARRIVE_S); player.seat = null; d.update(0.1); expect(purse.chips).toBe(500); expect(d.view().state).toBe('idle');
    purse.bet(450); player.seat = seat; expect(d.book(0, 'short')).toBe(false); expect(purse.chips).toBe(50);
  });
});

describe('valet', () => {
  const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
  const mkFleet = () => {
    const f = { vehicles: [] };
    f.spawnPersonal = (kind) => { const v = { kind, personal: true, mode: 'parked', spec: { name: kind }, mesh: new THREE.Object3D(), x: 0, y: 0, z: 0 }; f.vehicles = [v]; return v; };
    return f;
  };
  const d = world(VALET.dropOff);
  const park = (fleet) => Object.assign(fleet.spawnPersonal('jeep'), { x: d.x + 3, y: FLOOR.ground, z: d.z });

  it('hand over, persist, reload, bring back', () => {
    const player = mkPlayer({ x: d.x, y: FLOOR.ground, z: d.z }), storage = memory(), store = { set: vi.fn() }, purse = purseOf(100);
    let fleet = mkFleet(), v = createValet({ purse, player, fleet, store, storage });
    expect(v.handOver()).toBe(false); expect(purse.chips).toBe(100);
    park(fleet);
    expect(v.handOver()).toBe(true); expect(purse.chips).toBe(100 - VALET_FEE); v.update(FADE_S);
    expect(v.view().state).toBe('stored'); expect(fleet.vehicles[0].y).toBe(FLOOR.park);
    fleet = mkFleet(); v = createValet({ purse, player, fleet, store, storage });   // reload
    v.update(0.1); expect(fleet.vehicles[0].y).toBe(FLOOR.park); expect(v.view().state).toBe('stored');
    expect(v.bringBack()).toBe(true); v.update(FADE_S);
    expect(v.view().state).toBe('idle'); expect(fleet.vehicles[0].x).toBeCloseTo(world(PICKUP).x); expect(fleet.vehicles[0].y).toBe(FLOOR.ground);
    expect(storage.getItem(VALET_KEY)).toBe(null); expect(store.set).toHaveBeenLastCalledWith({ transition: false, fade: 0, fadeText: '' });
  });
  it('driving it out of the bay closes the ticket', () => {
    const player = mkPlayer({ x: d.x, y: FLOOR.ground, z: d.z }), fleet = mkFleet(), v = createValet({ purse: purseOf(100), player, fleet, store: { set() {} }, storage: memory() });
    park(fleet); v.handOver(); v.update(FADE_S); fleet.vehicles[0].mode = 'driven'; v.update(0.1); expect(v.view().state).toBe('idle');
  });
});
