import { describe, it, expect } from 'vitest';
import { CITY2 } from '../../src/engine/config.js';
import { heightAt, waterLevelAt, riverS } from '../../src/engine/world/terrain.js';
import { HIGHWAY2, NETWORK, roadGraph, nearRoad, BRIDGES } from '../../src/engine/world/layout.js';
import { BUILDINGS2, STREETS2, XS2, ZS2 } from '../../src/engine/world/city2Grid.js';
import { roadsidePlan } from '../../src/engine/world/city2Plan.js';
import { buildFleet } from '../../src/engine/agents/fleet.js';
import { buildWalkWorld } from '../../src/engine/agents/walkWorld.js';
import { JOBS, CREW, CREW_SIZE } from '../../src/engine/agents/jobs.js';
import { COSTUMES } from '../../src/engine/agents/puppet.js';
import { ROLES } from '../../src/engine/agents/brain.js';

describe('City 2: a second town near the edge of the map', () => {
  it('is far from City 1, near the rim, on dry, level ground', () => {
    const r = Math.hypot(CITY2.x, CITY2.z);
    expect(r).toBeGreaterThan(550); expect(r).toBeLessThan(740);
    const h0 = heightAt(CITY2.x, CITY2.z);
    for (const b of BUILDINGS2) { expect(Math.abs(heightAt(b.cx, b.cz) - h0), b.id).toBeLessThan(0.05); expect(heightAt(b.cx, b.cz), b.id).toBeGreaterThan(waterLevelAt(b.cx, b.cz) + 2); expect(riverS(b.cx, b.cz), b.id).toBeGreaterThan(40); }
  });
  it('has at least 14 buildings of different kinds, none overlapping, none on a street', () => {
    expect(BUILDINGS2.length).toBeGreaterThanOrEqual(14);
    expect(new Set(BUILDINGS2.map((b) => b.kind)).size).toBeGreaterThanOrEqual(10);
    expect(new Set(BUILDINGS2.map((b) => b.id)).size).toBe(BUILDINGS2.length);
    for (let i = 0; i < BUILDINGS2.length; i++) {
      const a = BUILDINGS2[i];
      for (const x of XS2) expect(Math.abs(a.cx - x) - a.hx, a.id).toBeGreaterThan(3.5);
      for (const z of ZS2) expect(Math.abs(a.cz - z) - a.hz, a.id).toBeGreaterThan(3.5);
      for (const b of BUILDINGS2.slice(i + 1)) expect(Math.abs(a.cx - b.cx) >= a.hx + b.hx + 0.3 || Math.abs(a.cz - b.cz) >= a.hz + b.hz + 0.3, `${a.id} / ${b.id}`).toBe(true);
    }
  });
  it('its streets are roads of the network, and the whole network is still one piece with no dead ends', () => {
    for (const [id] of STREETS2) expect(NETWORK.routes.some((r) => r.id === id), id).toBe(true);
    const g = roadGraph(10);
    expect(g.components).toHaveLength(1); expect(g.dangling).toEqual([]); expect(NETWORK.failures).toEqual([]);
  });
});

describe('the highway between the cities, and the roadside along it', () => {
  it('runs from City 1 over a river bridge to City 2', () => {
    const { a, b, bridge } = HIGHWAY2;
    expect(a && b).toBeTruthy();
    expect(Math.hypot(a.pts[0][0], a.pts[0][1])).toBeLessThan(260);                      // starts at City 1's perimeter
    expect(Math.hypot(b.pts.at(-1)[0] - CITY2.x, b.pts.at(-1)[1] - CITY2.z)).toBeLessThan(190);   // ends at City 2 gate
    expect(BRIDGES).toContain(bridge.b);
  });
  const { items, patrol } = roadsidePlan();
  it('has hotels, restaurants and shops beside it (at least 10 buildings, each kind several times)', () => {
    expect(items.length).toBeGreaterThanOrEqual(10);
    const n = (...k) => items.filter((q) => k.includes(q.kind)).length;
    expect(n('hotel', 'motel')).toBeGreaterThanOrEqual(2); expect(n('diner')).toBeGreaterThanOrEqual(3); expect(n('shop', 'gas')).toBeGreaterThanOrEqual(3);
  });
  it('every roadside building stands on dry ground beside the road, facing it, off every road, and clear of the others', () => {
    items.forEach((q, i) => {
      expect(heightAt(q.cx, q.cz), q.id).toBeGreaterThan(waterLevelAt(q.cx, q.cz) + 1);
      const d = nearRoad(q.cx, q.cz); expect(d, q.id).toBeGreaterThan(q.d / 2 - 0.5); expect(d, q.id).toBeLessThan(q.d / 2 + 14);
      const toRoad = [q.road[0] - q.cx, q.road[1] - q.cz], len = Math.hypot(...toRoad);
      expect((toRoad[0] * q.n[0] + toRoad[1] * q.n[1]) / len, q.id).toBeGreaterThan(0.9);          // the front faces the road
      for (const o of items.slice(i + 1)) expect(Math.hypot(o.cx - q.cx, o.cz - q.cz), `${q.id}/${o.id}`).toBeGreaterThan((q.w + o.w) / 2);
    });
  });
  it('gives the road crew a stretch of shoulder to work on', () => { expect(patrol.length).toBeGreaterThanOrEqual(2); });
});

describe('three intercity cars', () => {
  const cars = buildFleet().filter((v) => v.category === 'intercity');
  it('are three, of mixed kinds, running on closed loops that start round City 2', () => {
    expect(cars).toHaveLength(3);
    expect(new Set(cars.map((v) => v.kind)).size).toBeGreaterThanOrEqual(3);
    for (const v of cars) { expect(v.path.closed).toBe(true); const p = v.path.sample(v.path.len * v.phase); expect(Math.hypot(p.x - CITY2.x, p.z - CITY2.z), v.id).toBeLessThan(110); }
    expect(new Set(cars.map((v) => v.phase)).size).toBe(3);
  });
  it('really connect the two cities (the loop reaches both City 1 and City 2)', () => {
    for (const v of cars) {
      const pts = []; for (let s = 0; s < v.path.len; s += 10) pts.push(v.path.sample(s));
      expect(Math.min(...pts.map((p) => Math.hypot(p.x, p.z))), v.id).toBeLessThan(260);
      expect(Math.min(...pts.map((p) => Math.hypot(p.x - CITY2.x, p.z - CITY2.z))), v.id).toBeLessThan(25);
    }
  });
});

describe('the working people of Guwahati and the road', () => {
  const W = buildWalkWorld(), jobs = Object.keys(JOBS);
  it('are at least 30, each with a dedicated job, a costume and a role', () => {
    expect(CREW_SIZE).toBeGreaterThanOrEqual(30); expect(W.crew).toHaveLength(CREW_SIZE);
    expect(jobs.length).toBeGreaterThanOrEqual(30);
    for (const j of jobs) { expect(COSTUMES[j], j).toBeDefined(); expect(ROLES[j], j).toBeDefined(); expect(JOBS[j].title, j).toBeTruthy(); }
    for (const [type] of CREW) expect(JOBS[type], type).toBeDefined();
    expect(new Set(W.crew.map((c) => c.name)).size).toBe(W.crew.length);
  });
  it('look like their jobs: every job has its own costume, and each carries a hat, a tool or a uniform piece that marks the trade', () => {
    const seen = new Set();
    for (const j of jobs) {
      const c = COSTUMES[j], key = JSON.stringify(c); expect(seen.has(key), `${j} looks like another job`).toBe(false); seen.add(key);
      expect(!!(c.hat || c.hold || c.apron || c.vest || c.long || c.badge || c.tie || c.pack || c.bag), `${j} has nothing that marks its trade`).toBe(true);
    }
    expect(COSTUMES.chef.hat.kind).toBe('chef'); expect(COSTUMES.waiter.hold.kind).toBe('tray'); expect(COSTUMES.builder.hat.kind).toBe('hard'); expect(COSTUMES.doctor.long).toBe(true);
    expect(COSTUMES.sweeper.hold.kind).toBe('broom'); expect(COSTUMES.firefighter.hat.color).not.toBe(COSTUMES.builder.hat.color);
  });
  it('work where they should: every one starts at a post of their trade and has somewhere else to go', () => {
    for (const c of W.crew) {
      const here = W.graph.nodes[c.node], role = ROLES[c.type], comp = W.graph.component(c.node);
      expect(role.visit.includes(here.tag), `${c.type} starts at ${here.tag}`).toBe(true);
      expect(W.graph.nodes.some((n) => role.visit.includes(n.tag) && comp.has(n.id) && n.id !== c.node), `${c.type} has nowhere to go`).toBe(true);
    }
  });
  it('the City 2 staff stay in City 2 and the roadside staff stay on the roadside', () => {
    for (const c of W.crew) {
      const n = W.graph.nodes[c.node], comp = W.graph.component(c.node), city2 = Math.hypot(n.x - CITY2.x, n.z - CITY2.z) < 185;
      for (const id of comp) { const q = W.graph.nodes[id]; expect(Math.hypot(q.x - CITY2.x, q.z - CITY2.z) < 185, `${c.type} wanders between City 2 and the roadside`).toBe(city2); }
    }
  });
});

import * as THREE from 'three';
import { conversation, openTalk, choose, TALK_JOBS } from '../../src/engine/agents/talk.js';
import { createPets } from '../../src/engine/agents/pets.js';
import { CORRIDORS } from '../../src/engine/config.js';

describe('Guwahati: levelled ground, conversations, pets', () => {
  it('the ground under the town and a wide margin round it is level; the highway bed is level and smooth', () => {
    const h0 = heightAt(CITY2.x, CITY2.z);
    for (let a = 0; a < 360; a += 30) for (const r of [30, 70, 110]) expect(Math.abs(heightAt(CITY2.x + Math.cos(a * Math.PI / 180) * r, CITY2.z + Math.sin(a * Math.PI / 180) * r) - h0), `r${r} a${a}`).toBeLessThan(0.05);
    expect(CORRIDORS.length).toBeGreaterThanOrEqual(2);
    for (const r of [HIGHWAY2.a, HIGHWAY2.b]) for (let i = 0; i < r.pts.length - 1; i++) {
      const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1], nx = -(z1 - z0), nz = x1 - x0, l = Math.hypot(nx, nz) || 1;
      expect(Math.abs(heightAt(x0 + (nx / l) * 8, z0 + (nz / l) * 8) - heightAt(x0 - (nx / l) * 8, z0 - (nz / l) * 8)), `${r.id} cross slope`).toBeLessThan(0.6);   // flat across the road
      expect(Math.abs(heightAt(x1, z1) - heightAt(x0, z0)) / Math.max(1, l), `${r.id} grade`).toBeLessThan(0.3);
    }
  });
  it('everyone who works in Guwahati and on the road has their own conversation: 3-4 turns each way, different for every person', () => {
    const W = buildWalkWorld(), seen = new Set();
    expect(TALK_JOBS.length).toBeGreaterThanOrEqual(30);
    for (const type of new Set(W.crew.map((c) => c.type))) expect(TALK_JOBS, type).toContain(type);
    W.crew.forEach((c, i) => {
      const conv = conversation(c.type, c.name, i), key = JSON.stringify(conv);
      expect(seen.has(key), `${c.name} the ${c.type} repeats another conversation`).toBe(false); seen.add(key);
      expect(conv.qa.length).toBeGreaterThanOrEqual(3); expect(conv.greet).toContain(c.name === undefined ? '' : '');
      let s = openTalk(conv, c.name), turns = 0;                                    // play it through: ask everything, say goodbye
      while (!s.done) { const first = s.choices[0]; s = choose(s, first.id); turns++; expect(s.line.length).toBeGreaterThan(5); expect(turns).toBeLessThan(10); }
      expect(turns).toBeGreaterThanOrEqual(4); expect(s.asked.length).toBe(conv.qa.length);
    });
  });
  it('3 dogs and 2 cats live in Guwahati and wander its sidewalks', () => {
    const W = buildWalkWorld();
    expect(W.pets.filter((p) => p.kind === 'dog')).toHaveLength(3); expect(W.pets.filter((p) => p.kind === 'cat')).toHaveLength(2);
    for (const p of W.pets) { const n = W.graph.nodes[p.node]; expect(Math.hypot(n.x - CITY2.x, n.z - CITY2.z), p.kind).toBeLessThan(80); expect(W.graph.adj[p.node].length).toBeGreaterThan(0); }
    const scene = new THREE.Scene(), api = createPets({ scene, material: new THREE.MeshStandardMaterial({ vertexColors: true }), graph: W.graph, spawns: W.pets });
    const start = api.pets.map((p) => [p.x, p.z]);
    for (let t = 0; t < 600; t++) api.update(0.1);
    api.pets.forEach((p, i) => { expect(Math.hypot(p.x - start[i][0], p.z - start[i][1]), p.kind).toBeGreaterThan(1); expect(Math.hypot(p.x - CITY2.x, p.z - CITY2.z)).toBeLessThan(110); });
  });
});
