import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GlbPuppet } from '../../src/engine/agents/glbPuppet.js';
import { Puppet } from '../../src/engine/agents/puppet.js';
import { readFileSync } from 'node:fs';

// what ats.js calls on n.p
const USED = ['place', 'animate', 'wear'], FIELDS = ['root', 'head', 'armR'];

describe('GlbPuppet', () => {
  it('has every Puppet member ats.js uses, and place/animate work', () => {
    const body = { root: new THREE.Group(), update: () => { body.n++; }, n: 0 };
    const g = Object.create(GlbPuppet.prototype); Object.assign(g, { body, root: body.root, head: new THREE.Object3D(), armR: new THREE.Group() });
    for (const m of USED) { expect(typeof Puppet.prototype[m]).toBe('function'); expect(typeof g[m]).toBe('function'); }
    for (const f of FIELDS) expect(g[f]).toBeTruthy();
    g.place(1, 2, 3, 0.5); g.animate(0.1, 'walk', 1.6, false); g.animate(0.1, 'idle', 0, false); g.wear('vest');
    expect(g.root.position.toArray()).toEqual([1, 2, 3]); expect(g.root.rotation.y).toBe(0.5); expect(body.n).toBe(2);
  });
  it('ats.js only calls those members on a person body', () => {
    const src = readFileSync('src/engine/gameplay/ats.js', 'utf8');
    const used = new Set([...src.matchAll(/\.p\.([a-zA-Z]+)/g)].map((m) => m[1]));
    for (const u of ['company', 'events', 'id', 'reward', 'stage']) used.delete(u);   // (those are on other objects: p = a plan / pass)
    expect([...used].every((u) => USED.includes(u) || FIELDS.includes(u))).toBe(true);
  });
});
