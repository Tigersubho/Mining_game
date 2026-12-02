import * as THREE from 'three';
import { Puppet } from '../agents/puppet.js';
import { createPickaxe, createScubaGear } from './gear.js';
import { OUTFITS } from './outfits.js';

const SWING_TIME = 0.6, IMPACT_AT = 0.3;

/**
 * The player's body, low-poly: a merged-mesh Puppet (the miner costume) with the pickaxe and scuba gear attached.
 * Same API the Player uses as the .glb character: root, update(dt, state), setEquipped, setScuba, swing, onImpact, swingT.
 */
export class LowPolyCharacter {
  constructor(material) {
    this.material = material; this.outfit = 'miner'; this.skin = 'classic';
    this.puppet = new Puppet('miner', material, 0);
    this.root = this.puppet.root;
    this.pose = null; this.poseProp = null;
    this.swingT = -1; this.impacted = false; this.onImpact = null;
    this.equipped = false;
    this.tool = 'pick'; this.sensor = null; // the hand-mounted survey instrument (replaces the pickaxe in the hand)
    this.pick = createPickaxe();
    const gear = createScubaGear();
    this.scubaBack = gear.back; this.scubaMask = gear.mask;
    this.puppet.torso.add(this.scubaBack);
    this.puppet.head.add(this.scubaMask);
    this.lampMesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2c0 })); // the headlamp bulb on the hat
    this.lampMesh.position.set(0, 0.13, 0.19); this.lampMesh.visible = false; this.puppet.head.add(this.lampMesh);
    this.setEquipped(false);
  }

  /** change clothes: a new body of the chosen costume goes into the same root, and the gear (scuba, lamp, pickaxe, what is held) moves over to it */
  setOutfit(key) {
    const o = OUTFITS[key]; if (!o || key === this.outfit) return false;
    const np = new Puppet(o.costume, this.material, 0);
    this.root.remove(this.puppet.model); this.root.add(np.model); this.puppet = np; this.outfit = key;
    np.torso.add(this.scubaBack); np.head.add(this.scubaMask); np.head.add(this.lampMesh); this.setEquipped(this.equipped); this.setPose(this.pose, this.poseProp); return true;
  }

  setEquipped(on) {
    this.equipped = on;
    this.pick.removeFromParent();
    this.sensor?.removeFromParent();
    const p = this.puppet, busy = this.held || this.pose, sensorInHand = on && !busy && this.tool === 'sensor' && this.sensor;
    this.held?.removeFromParent(); if (this.held) { p.armR.add(this.held); this.held.position.set(0.02, -0.6, 0.1); this.held.rotation.set(0.35, 0, 0); } // an SHMS instrument / report carried in the right hand
    this.pick.visible = on && !sensorInHand && !busy;   // (stowed = out of sight: Q / F bring it to the hand)
    if (on && !sensorInHand && !busy) { p.armR.add(this.pick); this.pick.position.set(0, -0.57, 0.04); this.pick.rotation.set(0.5, 0, 0); }
    else { p.torso.add(this.pick); this.pick.position.set(0.04, 0.3, -0.2); this.pick.rotation.set(0.1, 0, -0.55); } // stowed on the back
    if (sensorInHand) { p.armR.add(this.sensor); this.sensor.position.set(0, -0.6, 0.02); this.sensor.rotation.set(0.45, 0, 0); }
  }

  /** something carried in the right hand (an SHMS instrument or the printed report); null = empty-handed. The pickaxe goes on the back. */
  setHeld(model) { this.held?.removeFromParent(); this.held = model; this.setEquipped(this.equipped); }

  /** a casino pose (casinoPoses.js: drink gamble slot clap cheer dance1-3 talk ...; standing, or seated at a table / stool when the player sits) with a prop in the right hand; null = none.
   *  Walking and swimming cancel nothing but override the animation; the pickaxe is stowed while a pose is on. */
  setPose(name, prop = null) {
    this.pose = name || null; this.poseProp = this.pose ? prop : null;
    this.puppet.hold(this.poseProp); this.setEquipped(this.equipped);
  }

  /** drink on / off: a glass (or 'mug' / 'cocktail') in the hand, raised to the mouth now and then */
  drink(on, prop = 'glass') { this.setPose(on ? 'drink' : null, prop); }

  /** the hand instrument model (null = none fitted) */
  setSensorModel(model) {
    this.sensor?.removeFromParent();
    this.sensor = model;
    this.setEquipped(this.equipped);
  }

  /** safety gear (delegates to the puppet) */
  wear(kind, on = true) { this.puppet.wear(kind, on); }

  setLamp(on) { this.lampMesh.visible = on; if (on) this.lampMesh.material.color.setRGB(2.2, 1.95, 1.45); }   // (an HDR warm bulb: the night bloom makes it glow)

  setScuba(on) { this.scubaBack.visible = this.scubaMask.visible = on; }

  swing() {
    if (this.held || this.pose || !this.equipped || this.swingT >= 0 || (this.tool === 'sensor' && this.sensor)) return false;
    this.swingT = 0; this.impacted = false;
    return true;
  }

  /** state: {speed, grounded, vy, swimming} */
  update(dt, s) {
    const P = this.pose, still = P && !s.swimming && !(s.speed > 0.3 && s.grounded && !s.sitting);
    const anim = still ? (s.sitting ? 'sit' + P[0].toUpperCase() + P.slice(1) : P) : s.sitting ? 'sit' : s.swimming ? 'swim' : s.speed > 0.3 && s.grounded ? 'walk' : 'idle';
    this.puppet.animate(dt, anim, s.speed, !!s.sitting);
    const arm = this.puppet.armR;
    if (this.swingT >= 0) {
      this.swingT += dt;
      if (!this.impacted && this.swingT >= IMPACT_AT) { this.impacted = true; this.onImpact?.(); }
      if (this.swingT >= SWING_TIME) this.swingT = -1;
    }
    if (still) return;                                                             // (the pose drives the arms)
    if (s.sitting) arm.rotation.x = this.held ? -0.85 : -0.5;                      // seated: hands in the lap
    else if (this.held && !s.swimming) arm.rotation.x = -0.85; // holding something out in front
    else if (this.equipped && !s.swimming && this.tool === 'sensor' && this.sensor) arm.rotation.x = -0.45; // instrument held out in front
    else if (this.equipped && !s.swimming) {
      const t = this.swingT;
      arm.rotation.x = t < 0 ? -0.5 : t < IMPACT_AT ? THREE.MathUtils.lerp(-0.5, -2.6, t / IMPACT_AT) : THREE.MathUtils.lerp(-2.6, 0.2, (t - IMPACT_AT) / (SWING_TIME - IMPACT_AT));
    }
  }
}
