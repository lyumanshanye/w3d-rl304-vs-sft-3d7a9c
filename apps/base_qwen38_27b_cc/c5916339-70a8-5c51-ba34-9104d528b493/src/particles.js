import * as THREE from 'three';
import { groundHeight, riftDist } from './terrain.js';

// soft round sprite via canvas
function makeSprite(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class Pool {
  constructor({ count, size, color, blending = THREE.AdditiveBlending, opacity = 1, sprite, depthWrite = false }) {
    this.count = count;
    this.pts = [];
    for (let i = 0; i < count; i++) {
      this.pts.push({
        pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        life: 0, maxLife: 1, size: size, active: false, seed: Math.random() * 10
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: sprite || makeSprite('rgba(255,255,255,1)', 'rgba(255,180,90,0.6)') },
        uOpacity: { value: opacity },
        uPixelRatio: { value: 1 }
      },
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        varying float vAlpha; varying vec3 vColor;
        uniform float uPixelRatio;
        void main() {
          vAlpha = aAlpha; vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (140.0 / max(0.1, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap; uniform float uOpacity;
        varying float vAlpha; varying vec3 vColor;
        void main() {
          vec4 tx = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor, tx.a * vAlpha * uOpacity);
        }
      `,
      transparent: true, depthWrite, blending
    });
    this.mat = mat;
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.cursor = 0;
  }

  spawn(pos, vel, life, size, color) {
    const p = this.pts[this.cursor];
    this.cursor = (this.cursor + 1) % this.count;
    p.pos.copy(pos); p.vel.copy(vel);
    p.life = life; p.maxLife = life; p.size = size; p.active = true;
    p.cr = color.r; p.cg = color.g; p.cb = color.b;
  }

  update(dt) {
    const pos = this.geo.attributes.position.array;
    const aSize = this.geo.attributes.aSize.array;
    const aAlpha = this.geo.attributes.aAlpha.array;
    const aColor = this.geo.attributes.aColor.array;
    for (let i = 0; i < this.count; i++) {
      const p = this.pts[i];
      if (!p.active) { aAlpha[i] = 0; continue; }
      p.life -= dt;
      if (p.life <= 0) { p.active = false; aAlpha[i] = 0; continue; }
      p.pos.addScaledVector(p.vel, dt);
      if (p.drag) p.vel.multiplyScalar(1 - p.drag * dt);
      if (p.buoy) p.vel.y += p.buoy * dt;
      if (p.wobble) {
        p.vel.x += Math.sin(p.life * 6 + p.seed) * p.wobble * dt;
        p.vel.z += Math.cos(p.life * 5 + p.seed * 1.7) * p.wobble * dt;
      }
      const k = p.life / p.maxLife;
      pos[i * 3] = p.pos.x; pos[i * 3 + 1] = p.pos.y; pos[i * 3 + 2] = p.pos.z;
      aSize[i] = p.size * (p.grow ? (1.6 - k * 0.6) : (0.4 + k * 0.6));
      aAlpha[i] = p.fadeCurve ? Math.sin(k * Math.PI) : k * k;
      aColor[i * 3] = p.cr; aColor[i * 3 + 1] = p.cg; aColor[i * 3 + 2] = p.cb;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
  }

  setPixelRatio(pr) { this.mat.uniforms.uPixelRatio.value = pr; }
}

export class ParticleFX {
  constructor(scene) {
    this.scene = scene;
    // embers: warm, drifting up from the rift
    this.embers = new Pool({
      count: 520, size: 0.05, blending: THREE.AdditiveBlending,
      sprite: makeSprite('rgba(255,240,200,1)', 'rgba(255,110,40,0.55)')
    });
    // sparks: fast, short-lived, for impacts
    this.sparks = new Pool({
      count: 320, size: 0.045, blending: THREE.AdditiveBlending,
      sprite: makeSprite('rgba(255,255,230,1)', 'rgba(255,170,60,0.6)')
    });
    // dust: soft gray puffs, normal blending
    this.dust = new Pool({
      count: 160, size: 0.16, blending: THREE.NormalBlending, opacity: 0.5,
      sprite: makeSprite('rgba(190,170,150,0.9)', 'rgba(120,100,90,0.35)')
    });
    // smoke: slow, big, dark
    this.smoke = new Pool({
      count: 120, size: 0.3, blending: THREE.NormalBlending, opacity: 0.4,
      sprite: makeSprite('rgba(90,70,60,0.8)', 'rgba(50,40,36,0.3)')
    });
    scene.add(this.embers.points, this.sparks.points, this.dust.points, this.smoke.points);
    this.emberRate = 60; // per second baseline
    this.emberBudget = 0;
    this._c1 = new THREE.Color(); this._c2 = new THREE.Color();
  }

  setPixelRatio(pr) {
    this.embers.setPixelRatio(pr); this.sparks.setPixelRatio(pr);
    this.dust.setPixelRatio(pr); this.smoke.setPixelRatio(pr);
  }

  spawnEmbers(dt, heat) {
    this.emberBudget += dt * (this.emberRate * (0.4 + heat * 1.6));
    while (this.emberBudget >= 1) {
      this.emberBudget -= 1;
      const x = (Math.random() * 2 - 1) * 10.5;
      const z = (Math.random() * 2 - 1) * 10.5;
      const d = riftDist(x, z);
      const nearRift = Math.max(0, 1 - d / 2.5);
      // bias toward rift
      if (Math.random() > nearRift * 0.8 + 0.15) continue;
      const y = groundHeight(x, z);
      const p = this.embers;
      const vel = new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.9 + heat * 0.8, (Math.random() - 0.5) * 0.3);
      const life = 2.2 + Math.random() * 2.6;
      const size = 0.03 + Math.random() * 0.05;
      const c = this._c1.setHSL(0.05 + Math.random() * 0.05, 1.0, 0.55 + Math.random() * 0.2);
      p.spawn(new THREE.Vector3(x, y + 0.05, z), vel, life, size, c);
      const pt = p.pts[(p.cursor + p.count - 1) % p.count];
      pt.buoy = 0.55 + heat * 0.5; pt.wobble = 0.5; pt.drag = 0.15; pt.fadeCurve = true;
    }
  }

  burst(pos, n, speed, color, opts = {}) {
    for (let i = 0; i < n; i++) {
      const dir = new THREE.Vector3(
        Math.random() - 0.5, Math.random() * 0.9 + (opts.up || 0.2), Math.random() - 0.5
      ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      const life = (opts.life || 0.5) * (0.5 + Math.random() * 0.8);
      const size = (opts.size || 0.04) * (0.6 + Math.random() * 0.8);
      const c = this._c1.copy(color);
      if (opts.spread) c.offsetHSL((Math.random() - 0.5) * opts.spread, 0, (Math.random() - 0.5) * 0.15);
      this.sparks.spawn(pos, dir, life, size, c);
      const pt = this.sparks.pts[(this.sparks.cursor + this.sparks.count - 1) % this.sparks.count];
      pt.drag = 2.2; pt.buoy = -1.6; pt.wobble = 0;
    }
  }

  dustPuff(pos, n = 3) {
    for (let i = 0; i < n; i++) {
      const dir = new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.8);
      this.dust.spawn(pos, dir, 0.9 + Math.random() * 0.7, 0.1 + Math.random() * 0.14, this._c1.set(0.55, 0.48, 0.42));
      const pt = this.dust.pts[(this.dust.cursor + this.dust.count - 1) % this.dust.count];
      pt.drag = 1.6; pt.buoy = 0.35; pt.wobble = 0.8; pt.grow = true; pt.fadeCurve = true;
    }
  }

  smokePuff(pos, n = 2) {
    for (let i = 0; i < n; i++) {
      const dir = new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4);
      this.smoke.spawn(pos, dir, 1.6 + Math.random() * 1.4, 0.2 + Math.random() * 0.2, this._c1.set(0.28, 0.22, 0.2));
      const pt = this.smoke.pts[(this.smoke.cursor + this.smoke.count - 1) % this.smoke.count];
      pt.drag = 0.8; pt.buoy = 0.5; pt.wobble = 1.2; pt.grow = true; pt.fadeCurve = true;
    }
  }

  deathBurst(w) {
    const c = w.side === 'a' ? this._c2.set(0xff, 0.72, 0.35) : this._c2.set(0.62, 0.8, 1.0);
    const p = w.pos.clone(); p.y += 0.35;
    this.burst(p, 26, 2.6, c, { up: 0.5, life: 0.7, size: 0.05, spread: 0.06 });
    this.smokePuff(p, 3);
    this.dustPuff(p, 4);
  }

  update(dt) {
    this.embers.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.smoke.update(dt);
  }
}
