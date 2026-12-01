import * as THREE from 'three';
import { buildTerrain, buildRiftCore, buildDebris, buildTable, BOARD } from './terrain.js';
import { ParticleFX } from './particles.js';
import { Battle } from './battle.js';
import { CameraRig } from './cameraRig.js';

// ---------------- renderer / scene ----------------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b0709');
scene.fog = new THREE.FogExp2('#120a08', 0.02);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(13, 11, 15);

// ---------------- lights ----------------
const hemi = new THREE.HemisphereLight('#3a2a3a', '#1a0f0a', 0.55);
scene.add(hemi);

const moon = new THREE.DirectionalLight('#8fa8c8', 1.05);
moon.position.set(-14, 18, -8);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -16; moon.shadow.camera.right = 16;
moon.shadow.camera.top = 16; moon.shadow.camera.bottom = -16;
moon.shadow.camera.near = 2; moon.shadow.camera.far = 60;
moon.shadow.bias = -0.0015;
scene.add(moon);

const rim = new THREE.DirectionalLight('#ff7a3c', 0.35);
rim.position.set(10, 6, 12);
scene.add(rim);

// ---------------- sky dome ----------------
{
  const skyGeo = new THREE.SphereGeometry(90, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vP; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec3 d = normalize(vP);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(vec3(0.16,0.07,0.05), vec3(0.03,0.02,0.05), pow(h, 0.6));
        // ember horizon glow near the rift side
        col += vec3(0.35,0.12,0.04) * pow(1.0 - h, 3.0) * 0.9;
        // stars
        vec2 sp = d.xz / max(0.001, d.y + 0.3) * 60.0;
        float st = step(0.9985, hash(floor(sp))) * smoothstep(0.15, 0.5, h);
        col += vec3(st) * 0.7;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'sky';
  scene.add(sky);
}

// ---------------- world ----------------
buildTerrain(scene);
const rift = buildRiftCore(scene);
buildDebris(scene);
buildTable(scene);

const fx = new ParticleFX(scene);
const battle = new Battle(scene, fx, null);
const rig = new CameraRig(camera, renderer.domElement, battle);
battle.rig = rig;

// ---------------- HUD ----------------
const $ = id => document.getElementById(id);
const ui = {
  killsA: $('killsA'), killsB: $('killsB'), troopsA: $('troopsA'), troopsB: $('troopsB'),
  round: $('round'), phase: $('phase'), heatFill: $('heatFill'), heatPct: $('heatPct'),
  toast: $('toast'), flash: $('flash'), loader: $('loader')
};
let toastTimer = 0;
function toast(msg) {
  ui.toast.textContent = msg;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2200);
}
let flashA = 0;
function flashScreen(a) { flashA = Math.max(flashA, a); }

// controls
let emberLevel = 0.6;
const btnPause = $('btnPause'), btnRound = $('btnRound'), btnClimax = $('btnClimax');
const btnSpeed = $('btnSpeed'), btnEmbers = $('btnEmbers'), btnCam = $('btnCam');
const emberRange = $('emberRange');

function togglePause() {
  battle.paused = !battle.paused;
  btnPause.classList.toggle('on', !battle.paused);
  btnPause.innerHTML = battle.paused ? '&#9654; Resume' : '&#10074;&#10074; Pause';
  toast(battle.paused ? 'Battle Paused' : 'Battle Resumed');
}
btnPause.onclick = togglePause;
btnRound.onclick = () => { battle.spawnRound(battle.round + 1); toast('Round ' + battle.round + ' — The warbands regroup'); };
btnClimax.onclick = () => { battle.surge(); toast('RIFT SURGE'); flashScreen(0.5); };
const speeds = [1, 1.6, 2.5];
let speedIdx = 0;
btnSpeed.onclick = () => {
  speedIdx = (speedIdx + 1) % speeds.length;
  battle.speed = speeds[speedIdx];
  btnSpeed.textContent = 'Speed ' + speeds[speedIdx] + '×';
};
btnEmbers.onclick = () => {
  emberLevel = emberLevel > 0.5 ? 0.25 : 0.9;
  emberRange.value = Math.round(emberLevel * 100);
  btnEmbers.textContent = 'Embers: ' + (emberLevel > 0.5 ? 'High' : 'Low');
};
emberRange.oninput = () => {
  emberLevel = emberRange.value / 100;
  btnEmbers.textContent = 'Embers: ' + (emberLevel > 0.5 ? 'High' : 'Low');
};
btnCam.onclick = () => {
  const m = rig.mode === 'follow' ? 'free' : 'follow';
  rig.setMode(m);
  btnCam.textContent = 'Camera: ' + (m === 'follow' ? 'Follow' : 'Free');
  toast(m === 'follow' ? 'Camera follows the battle' : 'Free orbit — drag to explore');
};
window.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); togglePause(); }
  else if (e.key === 'r' || e.key === 'R') btnRound.onclick();
  else if (e.key === 'c' || e.key === 'C') btnCam.onclick();
  else if (e.key === 's' || e.key === 'S') btnSpeed.onclick();
  else if (e.key === 'x' || e.key === 'X') btnClimax.onclick();
});

// ---------------- resize ----------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------- main loop ----------------
const clock = new THREE.Clock();
let hudT = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  battle.update(dt, t);
  fx.spawnEmbers(dt * (battle.paused ? 0.25 : 1) * (0.3 + emberLevel * 1.4), battle.heat);
  fx.update(dt);
  rig.update(dt);

  // rift pulse — brightens with battle heat
  const pulse = 0.55 + 0.45 * Math.sin(t * (1.6 + battle.heat * 3.2)) + battle.heat * 0.9;
  rift.core.material.opacity = THREE.MathUtils.clamp(0.55 + pulse * 0.4, 0, 1);
  rift.glow.material.opacity = THREE.MathUtils.clamp(0.18 + pulse * 0.22, 0, 1);
  rift.light.intensity = 14 + pulse * 26 + battle.heat * 30;
  rift.light.position.y = 0.9 + Math.sin(t * 2.3) * 0.25;
  // hue shifts hotter with heat
  rift.core.material.color.setHSL(0.045 + 0.02 * Math.sin(t * 0.7), 1, 0.5 + battle.heat * 0.12);

  // sky time
  const sky = scene.getObjectByName('sky');
  if (sky) sky.material.uniforms.uTime.value = t;

  // screen flash decay
  if (flashA > 0.003) {
    flashA *= Math.pow(0.02, dt);
    ui.flash.style.opacity = flashA.toFixed(3);
  } else if (ui.flash.style.opacity !== '0') ui.flash.style.opacity = '0';

  // HUD @ ~8Hz
  hudT += dt;
  if (hudT > 0.12) {
    hudT = 0;
    ui.killsA.textContent = battle.kills.a;
    ui.killsB.textContent = battle.kills.b;
    ui.troopsA.textContent = battle.alive('a');
    ui.troopsB.textContent = battle.alive('b');
    ui.round.textContent = battle.round;
    ui.phase.textContent = battle.phase;
    ui.phase.classList.toggle('heat', battle.heat > 0.55);
    ui.heatFill.style.width = battle.heatPct + '%';
    ui.heatPct.textContent = battle.heatPct + '%';
  }

  renderer.render(scene, camera);
}
animate();

// hide loader after first frames
setTimeout(() => {
  ui.loader.classList.add('hide');
  toast('The warbands clash at the Emberfall Rift');
}, 900);
