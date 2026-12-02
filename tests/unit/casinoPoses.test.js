import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Puppet, COSTUMES } from '../../src/engine/agents/puppet.js';
import { CASINO_ANIMS, CASINO_POSES, CASINO_ROLES, PROP_KINDS } from '../../src/engine/agents/casinoPoses.js';
import { OUTFITS } from '../../src/engine/player/outfits.js';
import { LowPolyCharacter } from '../../src/engine/player/lowPolyCharacter.js';

const mat = new THREE.MeshStandardMaterial({ vertexColors: true });
const bones = (p) => [p.hips, p.torso, p.head, p.armL, p.armR, p.legL, p.legR];
const snap = (p) => bones(p).flatMap((b) => [b.rotation.x, b.rotation.y, b.rotation.z]).concat(p.hips.position.x, p.hips.position.y);
const run = (p, anim, secs, sp = 0, sit = false) => { for (let i = 0; i < secs * 60; i++) p.animate(1 / 60, anim, sp, sit); };
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) < e);

describe('casino animations', () => {
  it('lists the poses', () => { expect(CASINO_ANIMS).toEqual(expect.arrayContaining(['drink', 'dance1', 'dance2', 'dance3', 'deal', 'gamble', 'slot', 'tray', 'cheer', 'clap', 'bartend', 'spin', 'talk'])); });
  for (const anim of CASINO_ANIMS) for (const sit of [false, true]) {
    it(`${anim}${sit ? ' (seated)' : ''}: finite, bounded, loops`, () => {
      const p = new Puppet('dealer', mat, 1), sp = anim === 'tray' ? 1.2 : 0;
      run(p, anim, 3, sp, sit);
      const s = snap(p); expect(s.every(Number.isFinite)).toBe(true); expect(s.slice(0, -2).every((v) => Math.abs(v) < 3)).toBe(true);
      const c = CASINO_POSES[anim], rate = typeof c.rate === 'function' ? c.rate(sp) : c.rate, period = (2 * Math.PI) / rate, a = snap(p);
      run(p, anim, 0, sp, sit); for (let t = 0; t < period - 1e-9; t += 1 / 600) p.animate(1 / 600, anim, sp, sit);
      expect(near(a, snap(p), 0.05)).toBe(true);
    });
  }
  it('switching to idle leaves no residual offsets', () => {
    const p = new Puppet('dealer', mat, 2), idle = new Puppet('dealer', mat, 2);
    for (const anim of CASINO_ANIMS) { run(p, anim, 1, 1); run(p, 'idle', 3); }
    run(idle, 'idle', 3); const a = snap(p), b = snap(idle);
    expect(a.every((v, i) => Math.abs(v) < 0.1 || Math.abs(v - b[i]) < 0.1)).toBe(true);
    expect(Math.abs(p.hips.position.x) + Math.abs(p.head.rotation.z) + Math.abs(p.armR.rotation.z)).toBeLessThan(1e-3);
  });
  it("'sitDrink' is drink seated", () => {
    const a = new Puppet('dealer', mat, 1), b = new Puppet('dealer', mat, 1); run(a, 'sitDrink', 2); run(b, 'drink', 2, 0, true);
    expect(near(snap(a), snap(b), 1e-9)).toBe(true); expect(a.hips.position.y).toBeLessThan(0.6);
  });
  it('props attach and detach cleanly', () => {
    const p = new Puppet('bartender', mat, 0);
    for (const k of PROP_KINDS) { const m = p.hold(k); expect(m.parent).toBe(p.armR); }
    p.hold('cocktail', 'L', { garnish: 0xff0000 }); expect(p.armL.children.length).toBe(1);
    p.hold(null); p.hold(null, 'L'); expect(p.armR.children.length).toBe(0); expect(p.armL.children.length).toBe(0);
  });
});

describe('casino costumes', () => {
  it('every role builds with a skinned body and holds its props', () => {
    for (const [k, r] of Object.entries(CASINO_ROLES)) {
      expect(COSTUMES[r.costume], k).toBeTruthy();
      const p = new Puppet(r.costume, mat, 3, { female: r.female }); expect(p.body.isSkinnedMesh && p.head && p.armR && p.legL).toBeTruthy();
      expect(p.female).toBe(!!r.female);
      if (r.right) expect(p.hold(r.right)).toBeTruthy(); if (r.left) expect(p.hold(r.left, 'L')).toBeTruthy();
      run(p, r.anim, 1, 0); expect(snap(p).every(Number.isFinite)).toBe(true);
    }
  });
});

describe('player casino pose', () => {
  it('drink puts a glass in the hand, seated or standing, and clears again', () => {
    const c = new LowPolyCharacter(mat); c.setEquipped(true); c.drink(true);
    expect(c.pick.visible).toBe(false); expect(c.puppet.props.R).toBeTruthy();
    for (let i = 0; i < 180; i++) c.update(1 / 60, { speed: 0, grounded: true, vy: 0, swimming: false });
    const up = Math.min(...[...Array(120)].map(() => (c.update(1 / 60, { speed: 0, grounded: true, vy: 0, swimming: false }), c.puppet.armR.rotation.x)));
    expect(up).toBeLessThan(-1.8);
    c.update(1 / 60, { speed: 0, grounded: true, vy: 0, swimming: false, sitting: true }); expect(c.puppet.hips.position.y).toBeLessThan(0.92);
    const o = Object.keys(OUTFITS).find((k) => k !== c.outfit); c.setOutfit(o); expect(c.puppet.props.R).toBeTruthy();   // (the glass follows a change of clothes)
    c.drink(false); expect(c.puppet.props.R).toBeUndefined(); expect(c.pick.visible).toBe(true);
  });
});
