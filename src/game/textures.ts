import * as THREE from 'three';
import type { FacialExpression } from '../../shared/protocol.ts';

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  maxAnisotropy = 8,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  courtyardStone: THREE.CanvasTexture;
  walkwayCobble: THREE.CanvasTexture;
  meadowGrass: THREE.CanvasTexture;
  beachSand: THREE.CanvasTexture;
  warmWood: THREE.CanvasTexture;
  terracottaWall: THREE.CanvasTexture;
  cafeAwning: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createWorldTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Warm Terracotta Courtyard Tile (inspired by reference courtyard)
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const sCtx = stoneCanvas.getContext('2d')!;
  sCtx.fillStyle = '#9a684a';
  sCtx.fillRect(0, 0, 256, 256);
  const tileColors = ['#b47a57', '#a96e4c', '#bd835e', '#9f6645'];
  const tileSize = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const ox = (y % 2) * 32;
      sCtx.fillStyle = tileColors[(x * 3 + y * 5) % tileColors.length];
      sCtx.fillRect((x * tileSize + ox) % 256 + 2, y * tileSize + 2, tileSize - 4, tileSize - 4);
      if (x * tileSize + ox + tileSize > 256) {
        sCtx.fillRect(2, y * tileSize + 2, tileSize - 4 - (256 - (x * tileSize + ox)), tileSize - 4);
      }
    }
  }
  sCtx.strokeStyle = 'rgba(65, 36, 22, 0.42)';
  sCtx.lineWidth = 3;
  for (let y = 0; y <= 256; y += tileSize) {
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(256, y);
    sCtx.stroke();
  }
  const courtyardStone = configureTexture(stoneCanvas, 8, 8, maxAnisotropy);

  // 2. Walkway Cobblestone
  const cobbleCanvas = document.createElement('canvas');
  cobbleCanvas.width = 256;
  cobbleCanvas.height = 256;
  const cCtx = cobbleCanvas.getContext('2d')!;
  cCtx.fillStyle = '#6f6579';
  cCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = col * 52 + (row % 2) * 24 + 4;
      const cy = row * 43 + 4;
      const shade = 148 + ((row * 17 + col * 31) % 28);
      cCtx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 12})`;
      cCtx.beginPath();
      cCtx.roundRect(cx % 246, cy, 42, 34, 8);
      cCtx.fill();
    }
  }
  const walkwayCobble = configureTexture(cobbleCanvas, 4, 14, maxAnisotropy);

  // 3. Starlit Winter Meadow Grass with gentle Christmas frost & snow patches
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gCtx = grassCanvas.getContext('2d')!;
  gCtx.fillStyle = '#315953';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 620; i++) {
    const gx = (i * 73) % 256;
    const gy = (i * 139) % 256;
    gCtx.fillStyle = i % 3 === 0 ? '#3a6b62' : i % 3 === 1 ? '#264b46' : '#43796e';
    gCtx.fillRect(gx, gy, 3, 7);
  }
  // Soft powdery snow patches across the meadow
  for (let i = 0; i < 42; i++) {
    const sx = (i * 97 + 19) % 256;
    const sy = (i * 61 + 37) % 256;
    const sr = 10 + (i % 5) * 6;
    const sg = gCtx.createRadialGradient(sx, sy, 1, sx, sy, sr);
    sg.addColorStop(0, 'rgba(236, 246, 255, 0.52)');
    sg.addColorStop(0.6, 'rgba(226, 240, 255, 0.22)');
    sg.addColorStop(1, 'rgba(226, 240, 255, 0)');
    gCtx.fillStyle = sg;
    gCtx.beginPath();
    gCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    gCtx.fill();
  }
  const meadowGrass = configureTexture(grassCanvas, 26, 26, maxAnisotropy);

  // 4. Moonlight Beach Sand
  const sandCanvas = document.createElement('canvas');
  sandCanvas.width = 256;
  sandCanvas.height = 256;
  const sdCtx = sandCanvas.getContext('2d')!;
  sdCtx.fillStyle = '#d4bc96';
  sdCtx.fillRect(0, 0, 256, 256);
  sdCtx.strokeStyle = 'rgba(182, 152, 112, 0.45)';
  sdCtx.lineWidth = 4;
  for (let y = 16; y < 256; y += 32) {
    sdCtx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const py = y + Math.sin((x / 256) * Math.PI * 2) * 5;
      if (x === 0) sdCtx.moveTo(x, py);
      else sdCtx.lineTo(x, py);
    }
    sdCtx.stroke();
  }
  const beachSand = configureTexture(sandCanvas, 10, 6, maxAnisotropy);

  // 5. Warm Wood Planks
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 256;
  woodCanvas.height = 256;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#8b5a3c';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) {
    wCtx.fillStyle = i % 2 === 0 ? '#966343' : '#7f5034';
    wCtx.fillRect(0, i * 32, 256, 30);
    wCtx.fillStyle = 'rgba(46, 24, 12, 0.35)';
    wCtx.fillRect(0, i * 32 + 30, 256, 2);
  }
  const warmWood = configureTexture(woodCanvas, 3, 3, maxAnisotropy);

  // 6. Terracotta Plaster Wall
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 256;
  wallCanvas.height = 256;
  const wlCtx = wallCanvas.getContext('2d')!;
  wlCtx.fillStyle = '#cf8456';
  wlCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const wx = (i * 97) % 256;
    const wy = (i * 53) % 256;
    wlCtx.fillStyle = i % 2 === 0 ? 'rgba(255,220,185,0.08)' : 'rgba(110,52,25,0.08)';
    wlCtx.fillRect(wx, wy, 14, 6);
  }
  const terracottaWall = configureTexture(wallCanvas, 4, 2, maxAnisotropy);

  // 7. Café Striped Awning
  const awningCanvas = document.createElement('canvas');
  awningCanvas.width = 256;
  awningCanvas.height = 256;
  const aCtx = awningCanvas.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    aCtx.fillStyle = i % 2 === 0 ? '#c84b4b' : '#f8efe2';
    aCtx.fillRect(i * 32, 0, 32, 256);
  }
  const cafeAwning = configureTexture(awningCanvas, 2, 1, maxAnisotropy);

  // 8. Soft Radial Contact Shadow
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 8, 22, 0.58)');
  grad.addColorStop(0.55, 'rgba(10, 8, 22, 0.24)');
  grad.addColorStop(1, 'rgba(10, 8, 22, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  const all = [
    courtyardStone,
    walkwayCobble,
    meadowGrass,
    beachSand,
    warmWood,
    terracottaWall,
    cafeAwning,
    contactShadow,
  ];

  return {
    courtyardStone,
    walkwayCobble,
    meadowGrass,
    beachSand,
    warmWood,
    terracottaWall,
    cafeAwning,
    contactShadow,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}

/**
 * Generates an expressive chibi face texture mapped to the front hemisphere of the head.
 */
export function createChibiFaceTexture(
  skinTone: string,
  expression: FacialExpression,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skinTone;
  ctx.fillRect(0, 0, 512, 256);

  // Front of SphereGeometry (phiStart=0, u=0.25 -> +Z, wait: on default SphereGeometry, u=0.25 is +Z or -Z depending on rotation;
  // we draw centered at x=256 and align head mesh rotation so +Z faces front cleanly)
  const cx = 256;
  const eyeY = 126;
  const eyeOffset = 34;

  // Soft rosy cheeks
  const cheekAlpha = expression === 'blush' ? 0.52 : 0.28;
  for (const dir of [-1, 1]) {
    const chX = cx + dir * 50;
    const chY = eyeY + 24;
    const rg = ctx.createRadialGradient(chX, chY, 2, chX, chY, 18);
    rg.addColorStop(0, `rgba(242, 114, 134, ${cheekAlpha})`);
    rg.addColorStop(1, 'rgba(242, 114, 134, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(chX, chY, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#231820';
  ctx.fillStyle = '#231820';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';

  const drawOpenEye = (x: number, y: number, wide = false) => {
    const rx = wide ? 12 : 10.5;
    const ry = wide ? 15 : 13.5;
    ctx.fillStyle = '#1b1520';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute double specular highlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - 3.5, y - 4.5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 3.5, y + 3.5, 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawHappyArcEye = (x: number, y: number) => {
    ctx.beginPath();
    ctx.arc(x, y + 4, 12, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  };

  if (expression === 'happy') {
    drawHappyArcEye(cx - eyeOffset, eyeY);
    drawHappyArcEye(cx + eyeOffset, eyeY);
  } else if (expression === 'wink') {
    drawOpenEye(cx - eyeOffset, eyeY);
    drawHappyArcEye(cx + eyeOffset, eyeY);
  } else if (expression === 'surprised') {
    drawOpenEye(cx - eyeOffset, eyeY, true);
    drawOpenEye(cx + eyeOffset, eyeY, true);
  } else {
    drawOpenEye(cx - eyeOffset, eyeY);
    drawOpenEye(cx + eyeOffset, eyeY);
  }

  // Cute eyebrows
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#33222b';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + dir * eyeOffset, eyeY - 12, 12, Math.PI * 1.25, Math.PI * 1.75);
    ctx.stroke();
  }

  // Mouth
  ctx.strokeStyle = '#3d2228';
  ctx.lineWidth = 4;
  if (expression === 'surprised') {
    ctx.fillStyle = '#d96c75';
    ctx.beginPath();
    ctx.ellipse(cx, eyeY + 34, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'happy') {
    ctx.fillStyle = '#e06d7a';
    ctx.beginPath();
    ctx.arc(cx, eyeY + 26, 13, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, eyeY + 24, 11, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPolkaDressTexture(
  primaryColor: string,
  accentColor: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = primaryColor;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = accentColor;
  for (let y = 12; y < 128; y += 24) {
    for (let x = 12; x < 128; x += 24) {
      const ox = (Math.floor(y / 24) % 2) * 12;
      ctx.beginPath();
      ctx.arc((x + ox) % 128, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}
