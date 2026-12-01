import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class CameraRig {
  constructor(camera, dom, battle) {
    this.camera = camera;
    this.dom = dom;
    this.battle = battle;
    this.mode = 'follow'; // follow | free

    this.controls = new OrbitControls(camera, dom);
    this.controls.target.set(0, 0.4, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 34;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = Math.PI * 0.08;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.55;

    // impact focus
    this.focus = null;       // {pos, power, t, dur}
    this._goal = new THREE.Vector3();
    this._cur = new THREE.Vector3();

    // user interaction pauses auto-follow briefly
    this.userHold = 0;
    dom.addEventListener('pointerdown', () => { this.userHold = 2.5; });
    dom.addEventListener('wheel', () => { this.userHold = Math.max(this.userHold, 1.5); }, { passive: true });
  }

  setMode(m) {
    this.mode = m;
    this.controls.autoRotate = m === 'follow';
    if (m === 'free') this.focus = null;
  }

  onImpact(pos, power) {
    if (this.mode !== 'follow') return;
    const prev = this.focus;
    // strongest impact wins the focus
    if (!prev || power > prev.power * 0.8) {
      this.focus = {
        pos: pos.clone(),
        power,
        t: 0,
        dur: 0.9 + power * 0.5
      };
    }
  }

  update(dt) {
    this.userHold = Math.max(0, this.userHold - dt);
    const c = this.controls;

    if (this.mode === 'follow' && this.focus && this.userHold <= 0) {
      const f = this.focus;
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      // ease target toward impact, then back to center
      const pull = Math.sin(Math.min(1, k * 1.15) * Math.PI) * (0.35 + f.power * 0.4);
      this._goal.copy(c.target).lerp(f.pos, pull * 0.55);
      this._goal.y = 0.4 + pull * 0.3;
      c.target.lerp(this._goal, Math.min(1, dt * 4.5));
      // subtle dolly-in on big impacts
      const desired = THREE.MathUtils.clamp(17 - f.power * 4.5 * pull, 9, 22);
      const off = this.camera.position.clone().sub(c.target);
      const len = off.length();
      const nl = len + (desired - len) * Math.min(1, dt * 2.2);
      this.camera.position.copy(c.target).addScaledVector(off.normalize(), nl);
      if (k >= 1) this.focus = null;
    } else if (this.mode === 'follow' && !this.focus && this.userHold <= 0) {
      // drift target back to battlefield center
      c.target.lerp(this._goal.set(0, 0.4, 0), Math.min(1, dt * 0.8));
    }
    c.update();
  }
}
