import * as THREE from 'three';
import {
  regolithTexture,
  walnutTexture,
  brushedTexture,
  ceramicTexture,
  carbonTexture,
  hazardTexture,
} from './textures.js';

export const PALETTE = {
  ivory: { color: 0xe8e2d3, metalness: 0.38, roughness: 0.47 },
  steel: { color: 0xb8bcc0, metalness: 0.78, roughness: 0.32 },
  carbon: { color: 0x2a2d31, metalness: 0.27, roughness: 0.60 },
  timber: { color: 0x8a5a38, metalness: 0.08, roughness: 0.55 },
};

function pbr(params) {
  return new THREE.MeshStandardMaterial({
    metalness: 0,
    roughness: 0.5,
    ...params,
  });
}

export function createMaterials() {
  const ceramicMap = ceramicTexture();
  const brushedMap = brushedTexture();
  const carbonMap = carbonTexture();
  const walnutMap = walnutTexture();
  const regolithMap = regolithTexture();

  const ivory = pbr({ ...PALETTE.ivory, map: ceramicMap });
  const steel = pbr({ ...PALETTE.steel, map: brushedMap });
  const carbon = pbr({ ...PALETTE.carbon, map: carbonMap });
  const timber = pbr({ ...PALETTE.timber, map: walnutMap });
  const regolith = pbr({ color: 0x9a9486, map: regolithMap, metalness: 0.02, roughness: 0.97 });
  const regolithDark = pbr({ color: 0x6f6a60, map: regolithMap, metalness: 0.02, roughness: 0.98 });
  const hazard = pbr({ color: 0xffffff, map: hazardTexture(), metalness: 0.1, roughness: 0.7 });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x9fc4d8,
    metalness: 0.05,
    roughness: 0.08,
    transmission: 0.86,
    transparent: true,
    opacity: 0.32,
    thickness: 0.04,
    ior: 1.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.uEdgeTint = { value: new THREE.Color(0x7fb8d8) };
    shader.uniforms.uOpacity = { value: 0.32 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassWorld;\nvarying vec3 vGlassNormal;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGlassWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGlassNormal = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uEdgeTint;\nuniform float uOpacity;\nvarying vec3 vGlassWorld;\nvarying vec3 vGlassNormal;')
      .replace('#include <opaque_fragment>', `
        vec3 viewDir = normalize(cameraPosition - vGlassWorld);
        float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vGlassNormal))), 2.4);
        vec3 edge = uEdgeTint * fresnel * 1.6;
        gl_FragColor = vec4(outgoingLight + edge, uOpacity + fresnel * 0.45);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      `);
  };

  const sheen = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xdfe9ff) },
      uStrength: { value: 0.55 },
    },
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec3 vWorld;
      varying vec3 vNormal;
      void main() {
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 N = normalize(vNormal);
        float facing = abs(dot(N, V));
        float rim = pow(1.0 - facing, 3.0);
        float streak = pow(max(0.0, dot(N, normalize(vec3(-0.55, 0.75, 0.35)))), 48.0);
        float band = smoothstep(0.0, 0.18, abs(N.y)) * 0.25;
        float alpha = (rim * 0.55 + streak * 0.9 + band) * uStrength;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });

  const screen = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, toneMapped: false });
  const emissiveWarm = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  const emissiveCool = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, toneMapped: false });
  const suit = pbr({ color: 0xe9e4d6, metalness: 0.25, roughness: 0.55 });
  const suitDark = pbr({ color: 0x2c3138, metalness: 0.4, roughness: 0.45 });
  const visor = new THREE.MeshPhysicalMaterial({ color: 0x1a2a38, metalness: 0.9, roughness: 0.08, clearcoat: 1 });
  const pack = pbr({ color: 0xb8b2a2, metalness: 0.3, roughness: 0.6 });
  const rock = pbr({ color: 0x777268, map: regolithMap, metalness: 0.05, roughness: 0.95 });
  const rockDark = pbr({ color: 0x4d4a43, map: regolithMap, metalness: 0.05, roughness: 0.96 });
  const solar = new THREE.MeshPhysicalMaterial({
    color: 0x101826,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 0.8,
    clearcoatRoughness: 0.15,
  });
  const solarCell = new THREE.MeshBasicMaterial({ color: 0x1b3a5c, toneMapped: false });

  return {
    ivory, steel, carbon, timber, regolith, regolithDark, hazard, glass, sheen,
    screen, emissiveWarm, emissiveCool, suit, suitDark, visor, pack, rock, rockDark,
    solar, solarCell,
  };
}

export function applySheen(mesh, material) {
  const overlay = new THREE.Mesh(mesh.geometry, material.sheen);
  overlay.scale.setScalar(1.002);
  overlay.renderOrder = 2;
  mesh.add(overlay);
  return overlay;
}

export function makeLightmapTexture(size = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      const edge = Math.min(u, 1 - u, v, 1 - v) * 2;
      const ao = 0.55 + 0.45 * Math.min(1, edge * 1.8);
      const irradiance = 0.75 + 0.25 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      const val = Math.max(0, Math.min(255, 255 * ao * irradiance));
      const i = (y * size + x) * 4;
      img.data[i] = val;
      img.data[i + 1] = val;
      img.data[i + 2] = val;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
