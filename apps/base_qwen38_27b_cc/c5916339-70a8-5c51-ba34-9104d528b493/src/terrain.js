import * as THREE from 'three';

export const BOARD = { size: 24, half: 12, riftX: 0, riftW: 1.15 };

// deterministic hash noise
function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y) {
  let t = 0, amp = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { t += amp * vnoise(x * f, y * f); amp *= 0.5; f *= 2.1; }
  return t;
}

// distance to the rift centerline (with slight meander)
function riftDist(x, z) {
  const meander = Math.sin(z * 0.35) * 0.55 + Math.sin(z * 0.9 + 2.0) * 0.25;
  return Math.abs(x - meander);
}

export function groundHeight(x, z) {
  let h = 0;
  // broad volcanic undulation
  h += (fbm(x * 0.16 + 7.3, z * 0.16 + 2.1) - 0.5) * 1.15;
  h += (fbm(x * 0.55 + 13.7, z * 0.55 + 9.2) - 0.5) * 0.34;
  // raised rims flanking the rift
  const d = riftDist(x, z);
  const rim = Math.exp(-Math.pow((d - 2.1) * 0.55, 2)) * 0.55;
  h += rim;
  // the rift trench itself
  const t = Math.max(0, 1 - d / (BOARD.riftW * 1.9));
  h -= t * t * (1.5 + t * 0.9);
  // gentle bowl toward the edge
  const r = Math.sqrt(x * x + z * z) / BOARD.half;
  h += Math.max(0, r - 0.82) * 0.9;
  return h;
}

// 0 = solid rock, 1 = deep crack
export function crackAmount(x, z) {
  const d = riftDist(x, z);
  const main = Math.max(0, 1 - d / BOARD.riftW);
  // branching fissures
  let br = 0;
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + 0.7;
    const bx = Math.cos(ang), bz = Math.sin(ang);
    const px = x * bx + z * bz, pz = -x * bz + z * bx;
    const wob = Math.sin(px * 0.5 + i * 4.0) * 0.9;
    const dd = Math.abs(pz - wob);
    br = Math.max(br, Math.max(0, 1 - dd / 0.28) * Math.max(0, 1 - Math.abs(px) / 11) * 0.85);
  }
  // random small cracks
  const n = fbm(x * 0.9 + 40, z * 0.9 + 40);
  const sc = Math.max(0, 1 - Math.abs(n - 0.5) / 0.045) * 0.5;
  return Math.min(1, Math.max(main, br, sc));
}

export function buildTerrain(scene) {
  const SEG = 150;
  const geo = new THREE.PlaneGeometry(BOARD.size, BOARD.size, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const cLow = new THREE.Color('#1c1210');
  const cMid = new THREE.Color('#3a2a22');
  const cHigh = new THREE.Color('#574238');
  const cGlow = new THREE.Color('#ff5a1f');
  const cCool = new THREE.Color('#4a3a34');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    const cr = crackAmount(x, z);
    const d = riftDist(x, z);
    // base rock shading by height + noise
    const n = fbm(x * 0.8 + 3, z * 0.8 + 8);
    tmp.copy(cLow).lerp(cMid, THREE.MathUtils.clamp((h + 0.6) / 1.6, 0, 1));
    tmp.lerp(cHigh, THREE.MathUtils.clamp((h - 0.35) / 1.2, 0, 1) * 0.8);
    tmp.lerp(cCool, (n - 0.5) * 0.5);
    // molten glow inside cracks
    const glow = Math.pow(cr, 1.6);
    tmp.lerp(cGlow, glow * 0.95);
    // hot halo near the rift
    const halo = Math.exp(-d * 0.9) * 0.22;
    tmp.lerp(cGlow, halo);
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, metalness: 0.04
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// glowing rift core strip (animated via material.emissiveIntensity)
export function buildRiftCore(scene) {
  const pts = [];
  const N = 64;
  for (let i = 0; i <= N; i++) {
    const z = -BOARD.half + (i / N) * BOARD.size;
    const x = Math.sin(z * 0.35) * 0.55 + Math.sin(z * 0.9 + 2.0) * 0.25;
    pts.push(new THREE.Vector3(x, groundHeight(x, z) + 0.02, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 128, 0.16, 6, false);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff7a2a'),
    transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const core = new THREE.Mesh(geo, mat);
  core.name = 'riftCore';
  scene.add(core);

  // wider soft glow ribbon
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff4d12'),
    transparent: true, opacity: 0.32,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const glow = new THREE.Mesh(new THREE.TubeGeometry(curve, 128, 0.55, 6, false), glowMat);
  scene.add(glow);

  // point light riding the rift center
  const light = new THREE.PointLight('#ff6a22', 30, 16, 1.8);
  light.position.set(0, 1.2, 0);
  scene.add(light);

  return { core, glow, light, curve };
}

// scattered rocks + cinders
export function buildDebris(scene) {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: '#2e211c', roughness: 0.95, flatShading: true });
  const rockMat2 = new THREE.MeshStandardMaterial({ color: '#41302a', roughness: 0.9, flatShading: true });
  const geos = [
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.OctahedronGeometry(1, 0)
  ];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 46; i++) {
    const x = (rnd() * 2 - 1) * 10.6;
    const z = (rnd() * 2 - 1) * 10.6;
    if (riftDist(x, z) < 1.6) continue;
    const m = new THREE.Mesh(geos[i % 3], rnd() > 0.5 ? rockMat : rockMat2);
    const s = 0.12 + rnd() * rnd() * 0.55;
    m.scale.set(s * (0.8 + rnd() * 0.6), s * (0.5 + rnd() * 0.5), s * (0.8 + rnd() * 0.6));
    m.position.set(x, groundHeight(x, z) + s * 0.15, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  }
  // cinder cones (small)
  const coneMat = new THREE.MeshStandardMaterial({ color: '#241813', roughness: 1, flatShading: true });
  for (let i = 0; i < 7; i++) {
    const x = (rnd() * 2 - 1) * 10;
    const z = (rnd() * 2 - 1) * 10;
    if (riftDist(x, z) < 2.4) continue;
    const s = 0.5 + rnd() * 0.8;
    const c = new THREE.Mesh(new THREE.ConeGeometry(s, s * 0.7, 7), coneMat);
    c.position.set(x, groundHeight(x, z) + s * 0.28, z);
    c.castShadow = true; c.receiveShadow = true;
    group.add(c);
  }
  scene.add(group);
  return group;
}

// the tabletop: dark slab + rim frame under the terrain
export function buildTable(scene) {
  const g = new THREE.Group();
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD.size + 2.6, 0.55, BOARD.size + 2.6),
    new THREE.MeshStandardMaterial({ color: '#120c0a', roughness: 0.85, metalness: 0.15 })
  );
  slab.position.y = -1.85;
  g.add(slab);
  const rimMat = new THREE.MeshStandardMaterial({ color: '#241511', roughness: 0.5, metalness: 0.55 });
  const rimT = 0.34;
  const mk = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), rimMat);
    m.position.set(x, -1.7, z);
    g.add(m);
  };
  const S = BOARD.size + 2.6;
  mk(S, rimT, 0, S / 2 - rimT / 2);
  mk(S, rimT, 0, -S / 2 + rimT / 2);
  mk(rimT, S, S / 2 - rimT / 2, 0);
  mk(rimT, S, -S / 2 + rimT / 2, 0);
  // corner studs
  const studGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.8, 6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const s = new THREE.Mesh(studGeo, rimMat);
    s.position.set(sx * (S / 2 - rimT / 2), -1.72, sz * (S / 2 - rimT / 2));
    g.add(s);
  }
  scene.add(g);
  return g;
}
