import * as THREE from 'three';
import { Warrior, Banner } from './warriors.js';
import { groundHeight, riftDist } from './terrain.js';

const PER_SIDE = 12;

export class Battle {
  constructor(scene, fx, cameraRig) {
    this.scene = scene;
    this.fx = fx;
    this.rig = cameraRig;
    this.warriors = [];
    this.banners = [];
    this.heat = 0;              // 0..1 battle intensity
    this.heatTarget = 0;
    this.kills = { a: 0, b: 0 };
    this.round = 1;
    this.time = 0;
    this.paused = false;
    this.speed = 1;
    this.impactQueue = [];      // {pos, power, t}
    this.phase = 'First Blood';
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();

    this.spawnRound(1);
  }

  spawnRound(n) {
    this.round = n;
    this.kills = { a: 0, b: 0 };
    this.heat = 0.15;
    this.phase = 'First Blood';
    // clear old
    for (const w of this.warriors) this.scene.remove(w.group);
    for (const b of this.banners) this.scene.remove(b.group);
    this.warriors = [];
    this.banners = [];

    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let side of ['a', 'b']) {
      const dir = side === 'a' ? -1 : 1;
      for (let i = 0; i < PER_SIDE; i++) {
        const col = Math.floor(i / 4);
        const row = i % 4;
        const x = dir * (6.2 + col * 1.15 + rnd(-0.25, 0.25));
        const z = (row - 1.5) * 1.5 + rnd(-0.3, 0.3);
        const w = new Warrior(side, x, z, this);
        this.scene.add(w.group);
        this.warriors.push(w);
      }
      // two banners per side
      for (const bz of [-3.2, 3.2]) {
        const bx = dir * 8.6;
        const bn = new Banner(side, bx, bz);
        this.scene.add(bn.group);
        this.banners.push(bn);
      }
    }
  }

  nearestEnemy(w) {
    let best = null, bd = 1e9;
    for (const o of this.warriors) {
      if (o.side === w.side || o.dead) continue;
      const d = this._v.subVectors(o.pos, w.pos).lengthSq();
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  alive(side) { return this.warriors.filter(w => w.side === side && !w.dead).length; }

  // ---- event hooks from warriors ----
  onCharge(w) {
    this.bumpHeat(0.05);
  }

  onImpact(w, target, landed) {
    const p = w.pos.clone(); p.y += 0.4;
    const power = landed ? 0.5 + Math.random() * 0.5 : 0.2;
    this.impactQueue.push({ pos: p, power, t: 0 });
    if (landed) {
      this.bumpHeat(0.12);
      this.fx.burst(p, 8, 2.2, this._c(w), { up: 0.4, life: 0.4, size: 0.035 });
      this.fx.dustPuff(p, 2);
      // nearest banner snaps
      let bn = null, bd = 1e9;
      for (const b of this.banners) {
        const d = b.group.position.distanceToSquared(w.pos);
        if (d < bd) { bd = d; bn = b; }
      }
      if (bn && bd < 36) bn.addSnap(0.5 + Math.random() * 0.5);
    }
  }

  onHit(attacker, victim, dmg) {
    victim.hit(dmg, attacker);
    const p = victim.pos.clone(); p.y += 0.45;
    this.fx.burst(p, 10, 2.8, this._c(attacker), { up: 0.5, life: 0.5, size: 0.04 });
    this.bumpHeat(0.07);
    this.impactQueue.push({ pos: p, power: 0.35, t: 0 });
  }

  onDeath(w) {
    this.kills[w.side === 'a' ? 'b' : 'a']++;
    this.fx.deathBurst(w);
    this.bumpHeat(0.16);
    this.impactQueue.push({ pos: w.pos.clone().setY(w.pos.y + 0.4), power: 0.9, t: 0 });
    // banner snap
    for (const b of this.banners) {
      if (b.group.position.distanceTo(w.pos) < 7) b.addSnap(1.0);
    }
    this.checkPhase();
  }

  respawn(w) {
    const dir = w.side === 'a' ? -1 : 1;
    const x = dir * (9.5 + Math.random() * 1.2);
    const z = (Math.random() * 2 - 1) * 8;
    w.reset(x, z);
    this.scene.add(w.group);
  }

  _c(w) { return (w._cc = w._cc || (w.side === 'a' ? new THREE.Color(1, 0.62, 0.3) : new THREE.Color(0.55, 0.75, 1))); }

  bumpHeat(v) { this.heatTarget = Math.min(1, this.heatTarget + v); }

  checkPhase() {
    const total = this.kills.a + this.kills.b;
    const a = this.alive('a'), b = this.alive('b');
    if (a === 0 || b === 0) this.phase = a === 0 ? 'Frostborn Victory' : 'Emberkin Victory';
    else if (total >= 14) this.phase = 'Climax';
    else if (total >= 7) this.phase = 'Fierce Skirmish';
    else if (total >= 3) this.phase = 'Engaged';
    else this.phase = 'First Blood';
    // one-sided pressure raises heat
    if (a > 0 && b > 0) {
      const ratio = Math.abs(a - b) / PER_SIDE;
      this.heatTarget = Math.max(this.heatTarget, 0.25 + ratio * 0.5);
    }
  }

  surge() {
    // "Rift Surge" button: spike heat, push warriors into the middle
    this.heatTarget = 1;
    this.bumpHeat(0.6);
    for (const w of this.warriors) {
      if (w.dead) continue;
      w.state = 'charge';
      w.stateT = 0;
      const toC = this._v2.subVectors(this._v.set(0, 0, (Math.random() - 0.5) * 6), w.pos).setY(0).normalize();
      w.chargeVel.copy(toC).multiplyScalar(6);
    }
    // big rift flare
    this.impactQueue.push({ pos: new THREE.Vector3(0, 0.6, 0), power: 1.6, t: 0 });
  }

  update(dt, t) {
    if (this.paused) return;
    const sdt = dt * this.speed;
    this.time += sdt;

    // heat eases toward target, decays slowly
    this.heatTarget = Math.max(0, this.heatTarget - sdt * 0.045);
    this.heat += (this.heatTarget - this.heat) * Math.min(1, sdt * 2.2);

    for (const w of this.warriors) w.update(sdt, t);
    for (const b of this.banners) b.update(sdt, t, this.heat);

    // impact queue -> camera + flash
    for (let i = this.impactQueue.length - 1; i >= 0; i--) {
      const im = this.impactQueue[i];
      im.t += sdt;
      if (im.t > 0.9) this.impactQueue.splice(i, 1);
      else if (im.t < 0.25) this.rig.onImpact(im.pos, im.power);
    }
  }

  get heatPct() { return Math.round(this.heat * 100); }
}
