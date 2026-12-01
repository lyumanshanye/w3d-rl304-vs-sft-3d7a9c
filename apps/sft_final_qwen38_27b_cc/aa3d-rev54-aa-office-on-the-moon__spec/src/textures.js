import * as THREE from 'three';
import { rng } from './utils.js';

function canvasTexture(size, draw, repeat = [1, 1]) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function speckle(ctx, size, count, colors, maxR, alpha = 0.3) {
  const rand = rng(count + size);
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = alpha * (0.3 + rand());
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    const r = 0.5 + rand() * maxR;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function regolithTexture() {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#918b7d';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, 16000, ['#6f6a60', '#aaa496', '#c0b9a8', '#57534b', '#7d776c'], 2.2, 0.38);
    const rand = rng(42);
    for (let i = 0; i < 180; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(60,57,50,0.22)' : 'rgba(220,214,198,0.16)';
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, 2 + rand() * 14, 1 + rand() * 6, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [10, 10]);
}

export function walnutTexture() {
  return canvasTexture(512, (ctx, s) => {
    ctx.fillStyle = '#5a3824';
    ctx.fillRect(0, 0, s, s);
    const rand = rng(7);
    for (let i = 0; i < 70; i++) {
      const y = rand() * s;
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(35,18,10,0.35)' : 'rgba(150,95,58,0.22)';
      ctx.lineWidth = 0.8 + rand() * 3;
      ctx.beginPath();
      for (let x = 0; x <= s; x += 16) {
        const yy = y + Math.sin(x * 0.018 + i) * (4 + rand() * 8) + Math.sin(x * 0.06 + i * 2) * 2;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    speckle(ctx, s, 900, ['#2e1a0f', '#8a5a38', '#c08a5c'], 1.2, 0.18);
  }, [2, 2]);
}

export function brushedTexture() {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#b9b9b4';
    ctx.fillRect(0, 0, s, s);
    const rand = rng(99);
    for (let i = 0; i < 900; i++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(40,40,40,0.1)';
      ctx.lineWidth = 0.5 + rand();
      const y = rand() * s;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y + (rand() - 0.5) * 2);
      ctx.stroke();
    }
  }, [3, 3]);
}

export function ceramicTexture() {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#e7e1d2';
    ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, 2500, ['#cfc7b4', '#f7f2e6', '#b9b09c'], 1.1, 0.16);
  }, [2, 2]);
}

export function carbonTexture() {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#24272b';
    ctx.fillRect(0, 0, s, s);
    const rand = rng(5);
    for (let i = 0; i < 1200; i++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(120,130,140,0.16)' : 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1;
      const x = rand() * s;
      const y = rand() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 8, y + 8);
      ctx.stroke();
    }
  }, [2, 2]);
}

export function earthTexture() {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, '#123a63');
  ocean.addColorStop(0.5, '#1d5f92');
  ocean.addColorStop(1, '#123a63');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);
  const rand = rng(1234);
  const land = ['#2f6b45', '#557a4a', '#8a8a5c', '#3d7a55', '#6b6f48'];
  for (let i = 0; i < 90; i++) {
    const cx = rand() * w;
    const cy = h * (0.15 + rand() * 0.7);
    const rx = 20 + rand() * 90;
    const ry = 12 + rand() * 55;
    ctx.fillStyle = land[Math.floor(rand() * land.length)];
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(235,240,235,0.85)';
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.ellipse(rand() * w, h * (0.05 + rand() * 0.9), 30 + rand() * 90, 6 + rand() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const clouds = ctx.createLinearGradient(0, 0, 0, h);
  clouds.addColorStop(0, 'rgba(255,255,255,0.35)');
  clouds.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  clouds.addColorStop(1, 'rgba(255,255,255,0.3)');
  ctx.fillStyle = clouds;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function screenTexture(title, lines, accent = '#7fd4ff') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#071018';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = 'rgba(120,200,240,0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, 496, 304);
  ctx.fillStyle = accent;
  ctx.font = '600 26px monospace';
  ctx.fillText(title, 26, 50);
  ctx.fillStyle = 'rgba(160,220,255,0.8)';
  ctx.font = '18px monospace';
  lines.forEach((line, i) => ctx.fillText(line, 26, 92 + i * 28));
  ctx.fillStyle = 'rgba(120,200,240,0.12)';
  for (let i = 0; i < 8; i++) ctx.fillRect(26, 230 + i * 10, 400 - i * 30, 3);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function hazardTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#c8a13a';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#15171a';
    for (let i = -s; i < s * 2; i += 48) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 24, 0);
      ctx.lineTo(i + 24 + s, s);
      ctx.lineTo(i + s, s);
      ctx.fill();
    }
  }, [1, 1]);
}
