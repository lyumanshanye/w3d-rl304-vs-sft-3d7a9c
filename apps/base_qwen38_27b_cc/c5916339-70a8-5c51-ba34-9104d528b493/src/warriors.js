import * as THREE from 'three';
import { groundHeight, riftDist, BOARD } from './terrain.js';

const PALETTES = {
  a: { // Emberkin — warm
    body: 0x8a3b1e, trim: 0xffb347, skin: 0xd9a06b,
    banner: 0xff7a2a, bannerEdge: 0x3a1206, metal: 0xc98a4a
  },
  b: { // Frostborn — cool
    body: 0x2c4a66, trim: 0x9fd8ff, skin: 0xcdb8a8,
    banner: 0x4fa8e8, bannerEdge: 0x0d2233, metal: 0x9fb8c8
  }
};

// ---------- flag cloth shader ----------
function makeFlagMaterial(color, edgeColor) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSnap: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uEdge: { value: new THREE.Color(edgeColor) },
      uHeat: { value: 0 }
    },
    vertexShader: `
      uniform float uTime; uniform float uSnap; uniform float uHeat;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float x = uv.x; // 0 at pole -> 1 free end
        float t = uTime;
        float wind = 0.55 + 0.45 * uHeat;
        float w = sin(t * 7.0 + x * 6.0) * 0.16 * x * wind
                + sin(t * 13.0 + x * 11.0 + 1.7) * 0.07 * x * wind
                + uSnap * sin(x * 9.0 + t * 30.0) * 0.35 * x;
        p.z += w;
        p.y -= x * x * (0.12 + uSnap * 0.25);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor; uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        float e = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x)
                * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        vec3 c = mix(uEdge, uColor, e);
        // simple heraldic mark: diagonal slash
        float m = smoothstep(0.02, 0.0, abs(vUv.x * 0.7 + vUv.y * 0.5 - 0.55));
        c = mix(c, uEdge, m * 0.85);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
    side: THREE.DoubleSide
  });
  return mat;
}

// ---------- single warrior ----------
let _uid = 0;
export class Warrior {
  constructor(side, x, z, battle) {
    this.id = _uid++;
    this.side = side;
    this.battle = battle;
    this.palette = PALETTES[side];
    this.hp = 100;
    this.dead = false;
    this.state = 'advance';
    this.stateT = 0;
    this.speed = 1.5;
    this.target = null;
    this.atkCooldown = 0;
    this.swing = 0;          // 0..1 attack swing progress
    this.swingDur = 0.45;
    this.fallT = 0;
    this.fade = 1;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.chargeVel = new THREE.Vector3();
    this.pos = new THREE.Vector3(x, 0, z);

    this.build();
    this.pos.y = groundHeight(this.pos.x, this.pos.z);
    this.group.position.copy(this.pos);
  }

  build() {
    const P = this.palette;
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: P.body, roughness: 0.7, flatShading: true });
    const trimMat = new THREE.MeshStandardMaterial({ color: P.trim, roughness: 0.5, flatShading: true, emissive: P.trim, emissiveIntensity: 0.12 });
    const skinMat = new THREE.MeshStandardMaterial({ color: P.skin, roughness: 0.8, flatShading: true });
    const metalMat = new THREE.MeshStandardMaterial({ color: P.metal, roughness: 0.35, metalness: 0.7 });

    // legs
    const legGeo = new THREE.BoxGeometry(0.07, 0.22, 0.09);
    const legL = new THREE.Mesh(legGeo, bodyMat); legL.position.set(-0.06, 0.11, 0);
    const legR = new THREE.Mesh(legGeo, bodyMat); legR.position.set(0.06, 0.11, 0);
    this.legL = legL; this.legR = legR;
    // torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.13), bodyMat);
    torso.position.y = 0.34;
    // belt
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.045, 0.145), trimMat);
    belt.position.y = 0.245;
    // head + helm
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
    head.position.y = 0.52;
    const helm = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.1, 4), trimMat);
    helm.position.y = 0.615; helm.rotation.y = Math.PI / 4;
    // shoulders
    const shGeo = new THREE.BoxGeometry(0.09, 0.07, 0.12);
    const shL = new THREE.Mesh(shGeo, trimMat); shL.position.set(-0.14, 0.44, 0);
    const shR = new THREE.Mesh(shGeo, trimMat); shR.position.set(0.14, 0.44, 0);
    // right arm + weapon (spear)
    this.armR = new THREE.Group();
    this.armR.position.set(0.14, 0.44, 0);
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), bodyMat);
    armMesh.position.y = -0.08;
    this.armR.add(armMesh);
    const spear = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 5), metalMat);
    shaft.position.y = 0.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 4), metalMat);
    tip.position.y = 0.46;
    spear.add(shaft, tip);
    spear.position.set(0.02, -0.05, 0.05);
    spear.rotation.x = -0.5;
    this.spear = spear;
    this.armR.add(spear);
    // left arm + shield
    this.armL = new THREE.Group();
    this.armL.position.set(-0.14, 0.44, 0);
    const armMesh2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), bodyMat);
    armMesh2.position.y = -0.07;
    this.armL.add(armMesh2);
    if (Math.random() > 0.35) {
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 8), trimMat);
      shield.rotation.z = Math.PI / 2;
      shield.position.set(-0.05, -0.08, 0.06);
      this.armL.add(shield);
    }
    g.add(legL, legR, torso, belt, head, helm, shL, shR, this.armR, this.armL);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    this.group = g;
  }

  setTarget(t) { this.target = t; }
  clearTarget() { this.target = null; }

  groundY(x, z) { return groundHeight(x, z); }

  // ---- state machine ----
  update(dt, t) {
    if (this.dead) { this.updateDead(dt); return; }
    this.stateT += dt;
    this.atkCooldown = Math.max(0, this.atkCooldown - dt);
    const B = this.battle;

    // acquire / validate target
    if (!this.target || this.target.dead) {
      const t = B.nearestEnemy(this);
      this.target = t;
    }
    const target = this.target;
    const toT = target ? new THREE.Vector3().subVectors(target.pos, this.pos) : null;
    const dist = toT ? toT.length() : 99;
    toT && toT.normalize();

    switch (this.state) {
      case 'advance': {
        // march toward enemy line, avoid the rift trench
        let dir = toT ? toT.clone() : new THREE.Vector3(this.side === 'a' ? 1 : -1, 0, 0);
        const dx = this.pos.x + dir.x * 0.6, dz = this.pos.z + dir.z * 0.6;
        if (riftDist(dx, dz) < 1.5 && riftDist(this.pos.x, this.pos.z) < 2.2) {
          // steer around the rift
          const side = this.pos.x >= 0 ? 1 : -1;
          dir = new THREE.Vector3(side * 0.3, 0, Math.sign(Math.random() - 0.5) || 1).normalize();
        }
        this.moveAlong(dir, this.speed * 0.55, dt);
        if (dist < 3.4 && this.atkCooldown <= 0) {
          this.state = 'charge'; this.stateT = 0;
          this.chargeVel.copy(toT).multiplyScalar(5.2 + Math.random() * 1.6);
          B.onCharge(this);
        }
        break;
      }
      case 'charge': {
        this.moveAlong(this.chargeVel, 1, dt, true);
        if (dist < 0.62 || this.stateT > 0.85) {
          this.state = 'attack'; this.stateT = 0;
          this.swing = 0;
          B.onImpact(this, target, dist < 0.62);
        }
        break;
      }
      case 'attack': {
        if (target) this.face(target.pos);
        this.swing = Math.min(1, this.swing + dt / this.swingDur);
        if (this.swing >= 1) {
          if (target && !target.dead) {
            const d2 = this.pos.distanceTo(target.pos);
            if (d2 < 0.85) {
              const dmg = 26 + Math.random() * 22;
              B.onHit(this, target, dmg);
            }
          }
          this.atkCooldown = 0.55 + Math.random() * 0.7;
          this.state = Math.random() < 0.55 ? 'strafe' : 'advance';
          this.stateT = 0;
          this.strafeDir = Math.random() > 0.5 ? 1 : -1;
        }
        break;
      }
      case 'strafe': {
        if (!target) { this.state = 'advance'; break; }
        const perp = new THREE.Vector3(-toT.z, 0, toT.x).multiplyScalar(this.strafeDir);
        // keep roughly at combat range
        const radial = toT.clone().multiplyScalar(dist > 0.75 ? 0.5 : -0.5);
        const dir = perp.multiplyScalar(0.8).add(radial).normalize();
        this.moveAlong(dir, this.speed * 0.5, dt);
        this.face(target.pos);
        if (this.atkCooldown <= 0 && dist < 0.9) { this.state = 'attack'; this.stateT = 0; this.swing = 0; }
        if (this.stateT > 1.4) { this.state = 'advance'; this.stateT = 0; }
        break;
      }
    }

    // snap back if pushed into the trench
    if (riftDist(this.pos.x, this.pos.z) < 0.75) {
      const side = this.pos.x >= 0 ? 1 : -1;
      this.pos.x += side * dt * 2.5;
    }
    // keep on the board
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -11, 11);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -11, 11);
    this.pos.y = this.groundY(this.pos.x, this.pos.z);

    this.animate(dt, t);
    this.group.position.copy(this.pos);
  }

  moveAlong(dir, speed, dt, burst = false) {
    this.pos.addScaledVector(dir, speed * dt);
    this.faceDir(dir);
    this.moving = true;
    this.bobAmp = burst ? 0.5 : 0.3;
  }

  face(targetPos) {
    const dx = targetPos.x - this.pos.x, dz = targetPos.z - this.pos.z;
    this.group.rotation.y = Math.atan2(dx, dz);
  }
  faceDir(dir) {
    this.group.rotation.y = Math.atan2(dir.x, dir.z);
  }

  animate(dt, t) {
    const bob = this.moving ? Math.sin(t * 14 + this.bobPhase) * 0.028 * (this.bobAmp || 0.3) : Math.sin(t * 2.4 + this.bobPhase) * 0.008;
    this.group.position.y = this.pos.y + Math.max(0, bob);
    // leg swing
    const sw = this.moving ? Math.sin(t * 14 + this.bobPhase) * 0.55 : 0;
    this.legL.rotation.x = sw; this.legR.rotation.x = -sw;
    // charge lean
    const lean = this.state === 'charge' ? -0.5 : this.state === 'advance' ? -0.12 : 0;
    this.group.rotation.x += (lean - this.group.rotation.x) * Math.min(1, dt * 8);
    // attack swing: spear arc
    if (this.state === 'attack') {
      const s = this.swing;
      const arc = Math.sin(s * Math.PI);
      this.armR.rotation.x = -0.4 - arc * 1.9;
      this.armR.rotation.z = arc * 0.5;
      this.group.rotation.y += Math.sin(s * Math.PI) * 0.25 * dt * 10;
    } else {
      this.armR.rotation.x += ((this.moving ? -0.25 + Math.sin(t * 14 + this.bobPhase) * 0.15 : -0.15) - this.armR.rotation.x) * Math.min(1, dt * 6);
      this.armR.rotation.z *= 0.9;
    }
    this.armL.rotation.x = this.moving ? Math.sin(t * 14 + this.bobPhase + 1.2) * 0.3 : -0.1;
    // hit flash
    if (this.flashT > 0) {
      this.flashT -= dt;
      const f = this.flashT / 0.18;
      this.group.traverse(o => { if (o.isMesh && o.material.emissive) o.material.emissiveIntensity = f * 0.9 + (o.material.userData.baseEI || 0); });
    }
  }

  hit(dmg, from) {
    if (this.dead) return;
    this.hp -= dmg;
    this.flashT = 0.18;
    // knockback
    const kb = new THREE.Vector3().subVectors(this.pos, from.pos).setY(0).normalize().multiplyScalar(0.14);
    this.pos.add(kb);
    if (this.hp <= 0) this.die();
  }

  die() {
    this.dead = true;
    this.state = 'dead';
    this.fallT = 0;
    this.battle.onDeath(this);
  }

  updateDead(dt) {
    this.fallT += dt;
    const k = Math.min(1, this.fallT / 0.5);
    this.group.rotation.x = -Math.PI / 2 * k;
    this.group.position.y = this.pos.y + Math.sin(k * Math.PI) * 0.06;
    if (this.fallT > 2.2) {
      this.fade -= dt * 0.8;
      if (this.fade <= 0) {
        this.battle.respawn(this);
        return;
      }
      this.group.traverse(o => { if (o.isMesh && o.material.transparent === false) { o.material = o.material.clone(); o.material.transparent = true; } });
      this.group.traverse(o => { if (o.isMesh) o.material.opacity = this.fade; });
    }
  }

  reset(x, z) {
    this.dead = false; this.hp = 100; this.fade = 1;
    this.state = 'advance'; this.stateT = 0; this.swing = 0; this.fallT = 0;
    this.pos.set(x, groundHeight(x, z), z);
    this.group.rotation.set(0, this.side === 'a' ? 0 : Math.PI, 0);
    this.group.visible = true;
    this.group.traverse(o => {
      if (o.isMesh) { o.material.opacity = 1; o.material.transparent = false; o.material.emissiveIntensity = o.material.userData.baseEI || 0; }
    });
  }
}

// ---------- banner ----------
export class Banner {
  constructor(side, x, z) {
    const P = PALETTES[side];
    this.group = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.5, 6), poleMat);
    pole.position.y = 0.75; pole.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 6), poleMat);
    base.position.y = 0.06;
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: P.trim, emissive: P.trim, emissiveIntensity: 0.5, roughness: 0.4 }));
    finial.position.y = 1.54;
    this.flagMat = makeFlagMaterial(P.banner, P.bannerEdge);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34, 12, 6), this.flagMat);
    flag.position.set(0.27, 1.3, 0);
    this.group.add(pole, base, finial, flag);
    this.group.position.set(x, groundHeight(x, z), z);
    this.snap = 0;
  }
  addSnap(v) { this.snap = Math.min(1.6, this.snap + v); }
  update(dt, t, heat) {
    this.snap = Math.max(0, this.snap - dt * 1.4);
    this.flagMat.uniforms.uTime.value = t;
    this.flagMat.uniforms.uSnap.value = this.snap;
    this.flagMat.uniforms.uHeat.value = heat;
    this.group.rotation.z = Math.sin(t * 0.9 + this.group.position.x) * 0.02;
  }
}
