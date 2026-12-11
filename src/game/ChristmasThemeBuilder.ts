import * as THREE from 'three';
import type { GraphicsQuality } from '../types/game.ts';
import {
  CHRISTMAS_FIREPLACE_POS,
  CHRISTMAS_PORCH_TREES,
  CHRISTMAS_SLEIGH_POS,
  CHRISTMAS_SNOWMAN_POSITIONS,
  CHRISTMAS_TREE_POSITIONS,
  LAMP_POSITIONS,
} from './WorldData.ts';

interface GiftPalette {
  box: string;
  ribbon: string;
}

const GIFT_PALETTES: readonly GiftPalette[] = [
  { box: '#c82333', ribbon: '#f6c453' }, // Crimson & Gold
  { box: '#1f7a4c', ribbon: '#e63946' }, // Emerald & Ruby
  { box: '#1e4e8c', ribbon: '#e2e8f0' }, // Midnight Blue & Silver
  { box: '#f7efe2', ribbon: '#c82333' }, // Ivory Cream & Crimson
  { box: '#d99a26', ribbon: '#b91c1c' }, // Royal Gold & Deep Red
  { box: '#b83b72', ribbon: '#fef08a' }, // Berry Rose & Champagne
];

function createCandyCaneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fbf7f2';
  ctx.fillRect(0, 0, 128, 128);

  // Diagonal crimson peppermint stripes with thin accent pinstripes
  ctx.strokeStyle = '#d62839';
  ctx.lineWidth = 22;
  for (let i = -128; i < 256; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f87171';
  ctx.lineWidth = 4;
  for (let i = -128 + 16; i < 256; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.needsUpdate = true;
  return tex;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(235, 246, 255, 0.85)');
  grad.addColorStop(1, 'rgba(220, 240, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStarGeometry(outerR = 0.34, innerR = 0.15, depth = 0.08): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createBellLatheGeometry(scale = 1): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.32 * scale),
    new THREE.Vector2(0.06 * scale, 0.31 * scale),
    new THREE.Vector2(0.11 * scale, 0.25 * scale),
    new THREE.Vector2(0.13 * scale, 0.15 * scale),
    new THREE.Vector2(0.18 * scale, 0.05 * scale),
    new THREE.Vector2(0.24 * scale, 0.0),
    new THREE.Vector2(0.21 * scale, -0.015 * scale),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

export class ChristmasThemeBuilder {
  readonly group = new THREE.Group();

  private swingingBells: Array<{ node: THREE.Object3D; phase: number; amp: number }> = [];
  private rotatingStars: THREE.Object3D[] = [];
  private twinkleLightMats: Array<{ mat: THREE.MeshStandardMaterial; phase: number }> = [];
  private fireplaceFlame: THREE.Mesh | null = null;
  private fireplaceLight: THREE.PointLight | null = null;
  private snowPoints!: THREE.Points;
  private snowVelocities!: Float32Array;
  private snowBaseCount = 420;
  private activeSnowCount = 420;

  // Shared procedural materials & geometries for lean draw calls
  private readonly pineMat: THREE.MeshStandardMaterial;
  private readonly pineDarkMat: THREE.MeshStandardMaterial;
  private readonly snowMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly redRibbonMat: THREE.MeshStandardMaterial;
  private readonly hollyGreenMat: THREE.MeshStandardMaterial;
  private readonly berryRedMat: THREE.MeshStandardMaterial;
  private readonly starMat: THREE.MeshStandardMaterial;
  private readonly candyCaneMat: THREE.MeshStandardMaterial;
  private readonly ornamentMats: THREE.MeshStandardMaterial[];
  private readonly giftBoxMats: THREE.MeshStandardMaterial[];
  private readonly giftRibbonMats: THREE.MeshStandardMaterial[];

  private readonly starGeo: THREE.ExtrudeGeometry;
  private readonly bellGeo: THREE.LatheGeometry;
  private readonly bulbGeo: THREE.SphereGeometry;
  private readonly ornamentGeo: THREE.SphereGeometry;

  constructor(isSoftwareGl: boolean) {
    this.pineMat = new THREE.MeshStandardMaterial({
      color: '#185c3a',
      roughness: 0.84,
      metalness: 0.03,
    });
    this.pineDarkMat = new THREE.MeshStandardMaterial({
      color: '#11452b',
      roughness: 0.88,
      metalness: 0.02,
    });
    this.snowMat = new THREE.MeshStandardMaterial({
      color: '#f2f7ff',
      roughness: 0.86,
      metalness: 0.04,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: '#f8cb4c',
      roughness: 0.2,
      metalness: 0.88,
    });
    this.redRibbonMat = new THREE.MeshStandardMaterial({
      color: '#d62839',
      roughness: 0.38,
      metalness: 0.22,
    });
    this.hollyGreenMat = new THREE.MeshStandardMaterial({
      color: '#1b6b3a',
      roughness: 0.55,
      metalness: 0.06,
    });
    this.berryRedMat = new THREE.MeshStandardMaterial({
      color: '#e11d48',
      roughness: 0.28,
      metalness: 0.15,
    });
    this.starMat = new THREE.MeshStandardMaterial({
      color: '#fff2a6',
      emissive: '#ffbe2e',
      emissiveIntensity: 2.1,
      roughness: 0.22,
      metalness: 0.65,
    });

    const candyTex = createCandyCaneTexture();
    this.candyCaneMat = new THREE.MeshStandardMaterial({
      map: candyTex,
      roughness: 0.28,
      metalness: 0.08,
    });

    this.ornamentMats = [
      new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.16, metalness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.15, metalness: 0.86 }),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.18, metalness: 0.76 }),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.16, metalness: 0.82 }),
      new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.18, metalness: 0.75 }),
    ];

    this.giftBoxMats = GIFT_PALETTES.map(
      (p) => new THREE.MeshStandardMaterial({ color: p.box, roughness: 0.58, metalness: 0.06 }),
    );
    this.giftRibbonMats = GIFT_PALETTES.map(
      (p) => new THREE.MeshStandardMaterial({ color: p.ribbon, roughness: 0.26, metalness: 0.42 }),
    );

    const bulbPalette = [
      { color: '#fff3b0', emissive: '#ffbf3f', phase: 0.0 },
      { color: '#fecdd3', emissive: '#f43f5e', phase: 1.5 },
      { color: '#bbf7d0', emissive: '#22c55e', phase: 3.1 },
      { color: '#bae6fd', emissive: '#38bdf8', phase: 4.6 },
    ];
    this.twinkleLightMats = bulbPalette.map((b) => ({
      mat: new THREE.MeshStandardMaterial({
        color: b.color,
        emissive: b.emissive,
        emissiveIntensity: 2.0,
        roughness: 0.25,
      }),
      phase: b.phase,
    }));

    this.starGeo = createStarGeometry(0.36, 0.16, 0.08);
    this.bellGeo = createBellLatheGeometry(1);
    this.bulbGeo = new THREE.SphereGeometry(0.068, 7, 7);
    this.ornamentGeo = new THREE.SphereGeometry(0.11, 10, 10);

    // Assemble full Christmas Wonderland across all zones
    this.buildHeroChristmasTrees(isSoftwareGl);
    this.buildPorchMiniTreesAndDecor(isSoftwareGl);
    this.buildExtraGiftClusters(isSoftwareGl);
    this.buildHangingChristmasBells();
    this.buildWreathsAndGarlands();
    this.buildSnowmen(isSoftwareGl);
    this.buildCandyCanes(isSoftwareGl);
    this.buildSantasSleigh(isSoftwareGl);
    this.buildHouseChristmasFireplace();
    this.buildSnowfall(isSoftwareGl);
  }

  setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    if (!this.snowPoints) return;
    if (quality === 'low') {
      this.activeSnowCount = isSoftwareGl ? 140 : 200;
    } else if (quality === 'medium') {
      this.activeSnowCount = isSoftwareGl ? 220 : 320;
    } else {
      this.activeSnowCount = this.snowBaseCount;
    }
    this.snowPoints.geometry.setDrawRange(0, this.activeSnowCount);
  }

  update(delta: number, elapsed: number): void {
    // 1. Gently swing golden Christmas bells
    for (const b of this.swingingBells) {
      b.node.rotation.z = Math.sin(elapsed * 2.1 + b.phase) * b.amp;
      b.node.rotation.x = Math.cos(elapsed * 1.45 + b.phase) * (b.amp * 0.35);
    }

    // 2. Slowly rotate glowing Christmas tree star toppers
    for (let i = 0; i < this.rotatingStars.length; i++) {
      this.rotatingStars[i].rotation.y = elapsed * 0.75 + i * 1.1;
    }

    // 3. Soft festive twinkle on Christmas light strands
    for (const item of this.twinkleLightMats) {
      item.mat.emissiveIntensity = 1.5 + Math.sin(elapsed * 2.8 + item.phase) * 0.75;
    }

    // 4. Cozy indoor fireplace flicker
    if (this.fireplaceFlame && this.fireplaceLight) {
      this.fireplaceFlame.scale.y = 0.9 + Math.sin(elapsed * 10.5) * 0.16;
      this.fireplaceFlame.scale.x = 0.94 + Math.cos(elapsed * 8.2) * 0.08;
      this.fireplaceLight.intensity = 6.2 + Math.sin(elapsed * 9.0) * 1.1;
    }

    // 5. Gentle falling snowfall across the world
    if (this.snowPoints) {
      const pos = this.snowPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.activeSnowCount; i++) {
        const idx = i * 3;
        const speedY = this.snowVelocities[idx];
        const driftX = this.snowVelocities[idx + 1];
        const phase = this.snowVelocities[idx + 2];

        let x = pos.getX(i) + Math.sin(elapsed * 0.75 + phase) * driftX * delta;
        let y = pos.getY(i) - speedY * delta;
        let z = pos.getZ(i) + Math.cos(elapsed * 0.65 + phase) * driftX * delta;

        if (y < 0.05) {
          y = 21 + (i % 6);
          x = ((i * 59) % 92) - 46;
          z = ((i * 73) % 86) - 38;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }
  }

  private buildHeroChristmasTrees(isSoftwareGl: boolean): void {
    CHRISTMAS_TREE_POSITIONS.forEach((cfg, idx) => {
      const tree = this.createDecoratedChristmasTree(cfg.scale, isSoftwareGl, Boolean(cfg.hasPointLight), idx);
      tree.position.set(cfg.x, cfg.y, cfg.z);
      this.group.add(tree);
    });
  }

  private createDecoratedChristmasTree(
    scale: number,
    isSoftwareGl: boolean,
    withPointLight: boolean,
    seed: number,
  ): THREE.Group {
    const tree = new THREE.Group();

    // Red & Gold velvet tree skirt grounded cleanly above floor
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(1.38 * scale, 1.56 * scale, 0.05, 22),
      this.redRibbonMat,
    );
    skirt.position.y = 0.03;
    skirt.receiveShadow = true;
    tree.add(skirt);

    const skirtTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1.46 * scale, 0.045 * scale, 8, 28),
      this.goldMat,
    );
    skirtTrim.rotation.x = Math.PI / 2;
    skirtTrim.position.y = 0.055;
    tree.add(skirtTrim);

    // Sturdy wooden trunk
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2 * scale, 0.28 * scale, 1.05 * scale, 10),
      new THREE.MeshStandardMaterial({ color: '#593722', roughness: 0.9 }),
    );
    trunk.position.y = 0.52 * scale;
    trunk.castShadow = !isSoftwareGl;
    tree.add(trunk);

    // 4 Layered evergreen pine tiers with frosted snow collars
    const tiers = [
      { y: 1.52, r: 1.58, h: 1.55, mat: this.pineDarkMat },
      { y: 2.48, r: 1.28, h: 1.42, mat: this.pineMat },
      { y: 3.34, r: 0.96, h: 1.28, mat: this.pineDarkMat },
      { y: 4.12, r: 0.62, h: 1.12, mat: this.pineMat },
    ];

    tiers.forEach((tier, tIdx) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(tier.r * scale, tier.h * scale, 12),
        tier.mat,
      );
      cone.position.y = tier.y * scale;
      cone.rotation.y = tIdx * 0.45;
      cone.castShadow = !isSoftwareGl;
      cone.receiveShadow = true;
      tree.add(cone);

      // Subtle snow-frosted cap resting on upper half of each branch tier
      const snowCap = new THREE.Mesh(
        new THREE.ConeGeometry(tier.r * 0.72 * scale, tier.h * 0.42 * scale, 12),
        this.snowMat,
      );
      snowCap.position.y = (tier.y + tier.h * 0.3) * scale;
      snowCap.rotation.y = tIdx * 0.45;
      tree.add(snowCap);

      // Glossy metallic baubles & twinkling fairy lights ringing each tier
      const count = Math.max(5, 9 - tIdx * 2);
      const ringY = (tier.y - tier.h * 0.28) * scale;
      const ringR = tier.r * 0.86 * scale;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + tIdx * 0.65 + seed;
        const ox = Math.cos(a) * ringR;
        const oz = Math.sin(a) * ringR;

        const bauble = new THREE.Mesh(
          this.ornamentGeo,
          this.ornamentMats[(i + tIdx + seed) % this.ornamentMats.length],
        );
        bauble.scale.setScalar(scale * 0.9);
        bauble.position.set(ox, ringY, oz);
        tree.add(bauble);

        const lightA = a + Math.PI / count;
        const bulb = new THREE.Mesh(
          this.bulbGeo,
          this.twinkleLightMats[(i + tIdx) % this.twinkleLightMats.length].mat,
        );
        bulb.scale.setScalar(scale * 0.95);
        bulb.position.set(
          Math.cos(lightA) * ringR * 0.92,
          ringY + 0.22 * scale,
          Math.sin(lightA) * ringR * 0.92,
        );
        tree.add(bulb);
      }
    });

    // Spiraling golden tinsel ribbon wrapped around the tree
    const spiralPts: THREE.Vector3[] = [];
    const steps = 38;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = (1.05 + t * 3.35) * scale;
      const r = (1.42 * (1 - t * 0.76)) * scale;
      const angle = t * Math.PI * 6.5 + seed;
      spiralPts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
    const tinsel = new THREE.Mesh(
      new THREE.TubeGeometry(spiralCurve, 44, 0.032 * scale, 5, false),
      this.goldMat,
    );
    tree.add(tinsel);

    // Rotating 3D Golden Star topper
    const star = new THREE.Mesh(this.starGeo, this.starMat);
    star.scale.setScalar(scale * 0.95);
    star.position.y = 4.86 * scale;
    tree.add(star);
    this.rotatingStars.push(star);

    // Warm festive PointLight on marquee trees (kept sparse for mobile GPU performance)
    if (withPointLight) {
      const glow = new THREE.PointLight('#ffd27d', 7.5 * scale, 18 * scale, 1.6);
      glow.position.set(0, 3.2 * scale, 0);
      tree.add(glow);
    }

    // Ring of wrapped Christmas Gifts around the tree skirt!
    const giftCount = scale >= 1.2 ? 8 : 5;
    for (let i = 0; i < giftCount; i++) {
      const a = (i / giftCount) * Math.PI * 2 + seed * 0.5;
      const dist = (0.78 + (i % 2) * 0.34) * scale;
      const gw = (0.36 + (i % 3) * 0.1) * Math.min(1.15, scale);
      const gh = (0.28 + ((i + 1) % 3) * 0.09) * Math.min(1.15, scale);
      const gd = (0.34 + ((i + 2) % 2) * 0.11) * Math.min(1.15, scale);
      const gift = this.createGiftBox(gw, gh, gd, (i + seed) % GIFT_PALETTES.length, isSoftwareGl);
      gift.position.set(Math.cos(a) * dist, 0.04, Math.sin(a) * dist);
      gift.rotation.y = a + 0.4;
      tree.add(gift);
    }

    return tree;
  }

  private createGiftBox(
    w: number,
    h: number,
    d: number,
    paletteIdx: number,
    isSoftwareGl: boolean,
  ): THREE.Group {
    const gift = new THREE.Group();
    const boxMat = this.giftBoxMats[paletteIdx % this.giftBoxMats.length];
    const ribMat = this.giftRibbonMats[paletteIdx % this.giftRibbonMats.length];

    // Main wrapped box body (grounded at y = 0)
    const bodyH = h * 0.82;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, d), boxMat);
    body.position.y = bodyH / 2;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;
    gift.add(body);

    // Slightly wider gift lid
    const lidH = h * 0.22;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 1.07, lidH, d * 1.07), boxMat);
    lid.position.y = bodyH + lidH * 0.42;
    lid.castShadow = !isSoftwareGl;
    gift.add(lid);

    // Crossed satin ribbons wrapping both axes
    const ribW = Math.max(0.055, Math.min(w, d) * 0.19);
    const ribX = new THREE.Mesh(new THREE.BoxGeometry(w * 1.09, h * 1.02, ribW), ribMat);
    ribX.position.y = h * 0.51;
    gift.add(ribX);

    const ribZ = new THREE.Mesh(new THREE.BoxGeometry(ribW, h * 1.02, d * 1.09), ribMat);
    ribZ.position.y = h * 0.51;
    gift.add(ribZ);

    // Sculpted 4-loop satin bow + center knot on top
    const bowY = h * 1.04;
    const loopR = Math.max(0.05, Math.min(w, d) * 0.16);
    const loopGeo = new THREE.TorusGeometry(loopR, loopR * 0.34, 6, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const loop = new THREE.Mesh(loopGeo, ribMat);
      loop.position.set(Math.cos(a) * loopR * 0.9, bowY + loopR * 0.35, Math.sin(a) * loopR * 0.9);
      loop.rotation.y = -a;
      loop.rotation.x = 0.55;
      gift.add(loop);
    }

    const knot = new THREE.Mesh(new THREE.SphereGeometry(loopR * 0.55, 8, 8), ribMat);
    knot.position.y = bowY + loopR * 0.22;
    gift.add(knot);

    return gift;
  }

  private buildPorchMiniTreesAndDecor(isSoftwareGl: boolean): void {
    const potMat = new THREE.MeshStandardMaterial({ color: '#9e352b', roughness: 0.65 });

    CHRISTMAS_PORCH_TREES.forEach((pos, idx) => {
      const group = new THREE.Group();
      group.position.set(pos.x, 0, pos.z);

      // Decorative festive planter pot
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.44, 12), potMat);
      pot.position.y = 0.22;
      pot.castShadow = !isSoftwareGl;
      group.add(pot);

      const potRim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 16), this.goldMat);
      potRim.rotation.x = Math.PI / 2;
      potRim.position.y = 0.43;
      group.add(potRim);

      // 3-tier miniature snowy evergreen
      const miniTiers = [
        { y: 0.85, r: 0.52, h: 0.68 },
        { y: 1.28, r: 0.39, h: 0.58 },
        { y: 1.64, r: 0.25, h: 0.46 },
      ];
      miniTiers.forEach((t, ti) => {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(t.r, t.h, 10),
          ti % 2 === 0 ? this.pineDarkMat : this.pineMat,
        );
        cone.position.y = t.y;
        cone.castShadow = !isSoftwareGl;
        group.add(cone);

        for (let b = 0; b < 4; b++) {
          const a = (b / 4) * Math.PI * 2 + ti * 0.8;
          const bulb = new THREE.Mesh(
            this.bulbGeo,
            this.twinkleLightMats[(b + ti + idx) % this.twinkleLightMats.length].mat,
          );
          bulb.scale.setScalar(0.7);
          bulb.position.set(Math.cos(a) * t.r * 0.82, t.y - t.h * 0.2, Math.sin(a) * t.r * 0.82);
          group.add(bulb);
        }
      });

      const miniStar = new THREE.Mesh(this.starGeo, this.starMat);
      miniStar.scale.setScalar(0.45);
      miniStar.position.y = 1.98;
      group.add(miniStar);
      this.rotatingStars.push(miniStar);

      // Stacked gifts beside each porch mini tree (tucked neatly against the wall side)
      const sideDir = idx === 0 ? -1 : 1;
      const g1 = this.createGiftBox(0.36, 0.3, 0.34, idx === 0 ? 0 : 1, isSoftwareGl);
      g1.position.set(sideDir * 0.48, 0, -0.15);
      g1.rotation.y = sideDir * 0.35;
      group.add(g1);

      const g2 = this.createGiftBox(0.24, 0.22, 0.24, idx === 0 ? 3 : 4, isSoftwareGl);
      g2.position.set(sideDir * 0.44, 0.3, -0.12);
      g2.rotation.y = -sideDir * 0.4;
      group.add(g2);

      this.group.add(group);
    });
  }

  private buildExtraGiftClusters(isSoftwareGl: boolean): void {
    const clusters: Array<{ x: number; y: number; z: number; rotY: number; seed: number }> = [
      // Inside Romantic House beside sofa corner
      { x: -8.35, y: 0.18, z: -14.6, rotY: 0.4, seed: 1 },
      // Inside Romantic House near festive table
      { x: 8.3, y: 0.18, z: -10.2, rotY: -0.6, seed: 3 },
      // Twilight Coffee Shop wooden patio corner
      { x: -22.1, y: 0.1, z: 2.3, rotY: 0.5, seed: 2 },
      // Love Garden Gazebo deck corner (clear of bench & walking center)
      { x: 27.6, y: 0.22, z: -4.4, rotY: -0.8, seed: 4 },
      // Starlight Fun Fair ticket booth side
      { x: 16.55, y: 0, z: -23.1, rotY: 0.3, seed: 5 },
    ];

    for (const c of clusters) {
      const stack = new THREE.Group();
      stack.position.set(c.x, c.y, c.z);
      stack.rotation.y = c.rotY;

      const big = this.createGiftBox(0.46, 0.36, 0.42, c.seed, isSoftwareGl);
      stack.add(big);

      const med = this.createGiftBox(0.36, 0.32, 0.36, c.seed + 1, isSoftwareGl);
      med.position.set(0.48, 0, 0.12);
      med.rotation.y = 0.45;
      stack.add(med);

      const top = this.createGiftBox(0.28, 0.24, 0.28, c.seed + 2, isSoftwareGl);
      top.position.set(0.04, 0.36, -0.02);
      top.rotation.y = -0.35;
      stack.add(top);

      this.group.add(stack);
    }
  }

  private createBellCluster(scale = 1, twin = true): THREE.Group {
    const pivot = new THREE.Group();

    const makeSingleBell = (tiltZ: number, offsetX: number) => {
      const holder = new THREE.Group();
      holder.position.set(offsetX, 0, 0);
      holder.rotation.z = tiltZ;

      const shell = new THREE.Mesh(this.bellGeo, this.goldMat);
      shell.scale.setScalar(scale);
      shell.position.y = -0.32 * scale;
      holder.add(shell);

      const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 8, 8), this.goldMat);
      clapper.position.y = -0.33 * scale;
      holder.add(clapper);

      const loopRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.05 * scale, 0.015 * scale, 6, 12),
        this.goldMat,
      );
      loopRing.position.y = 0.02 * scale;
      holder.add(loopRing);

      return holder;
    };

    if (twin) {
      pivot.add(makeSingleBell(0.24, -0.1 * scale));
      pivot.add(makeSingleBell(-0.24, 0.1 * scale));
    } else {
      pivot.add(makeSingleBell(0, 0));
    }

    // Holly leaves + bright berries + crimson ribbon bow crowning the bells
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.11 * scale, 8, 6),
        this.hollyGreenMat,
      );
      leaf.scale.set(1.5, 0.45, 0.75);
      leaf.position.set(side * 0.16 * scale, 0.04 * scale, 0.06 * scale);
      leaf.rotation.z = -side * 0.35;
      pivot.add(leaf);

      const bowWing = new THREE.Mesh(
        new THREE.TorusGeometry(0.095 * scale, 0.032 * scale, 6, 12),
        this.redRibbonMat,
      );
      bowWing.position.set(side * 0.11 * scale, 0.08 * scale, 0.1 * scale);
      bowWing.rotation.z = side * 0.3;
      pivot.add(bowWing);
    }

    const berryGeo = new THREE.SphereGeometry(0.038 * scale, 7, 7);
    const berryOffsets: Array<[number, number, number]> = [
      [0, 0.06, 0.12],
      [-0.055, 0.02, 0.12],
      [0.055, 0.02, 0.12],
    ];
    for (const [bx, by, bz] of berryOffsets) {
      const berry = new THREE.Mesh(berryGeo, this.berryRedMat);
      berry.position.set(bx * scale, by * scale, bz * scale);
      pivot.add(berry);
    }

    return pivot;
  }

  private buildHangingChristmasBells(): void {
    const placements: Array<{
      x: number;
      y: number;
      z: number;
      rotY: number;
      scale: number;
      twin: boolean;
      amp: number;
    }> = [
      // Romantic House front doorway center (hero bells visible on Start Screen!)
      { x: 0, y: 3.74, z: -7.46, rotY: 0, scale: 1.35, twin: true, amp: 0.11 },
      // Porch Swing top beam flanking bells
      { x: -7.55, y: 2.94, z: -5.8, rotY: 0, scale: 0.9, twin: false, amp: 0.14 },
      { x: -4.95, y: 2.94, z: -5.8, rotY: 0, scale: 0.9, twin: false, amp: 0.14 },
      // Twilight Coffee Shop striped awning hanging bells
      { x: -22.4, y: 3.05, z: -6.2, rotY: Math.PI / 2, scale: 0.95, twin: true, amp: 0.12 },
      { x: -22.4, y: 3.05, z: 0.2, rotY: Math.PI / 2, scale: 0.95, twin: true, amp: 0.12 },
      // Love Garden Heart Photo Arch peak bell
      { x: 25.0, y: 3.76, z: 7.2, rotY: 0, scale: 1.15, twin: true, amp: 0.12 },
      // Love Garden Gazebo entrance bell
      { x: 20.9, y: 3.88, z: -2.0, rotY: -Math.PI / 2, scale: 1.05, twin: true, amp: 0.1 },
    ];

    placements.forEach((p, idx) => {
      const bell = this.createBellCluster(p.scale, p.twin);
      bell.position.set(p.x, p.y, p.z);
      bell.rotation.y = p.rotY;
      this.group.add(bell);
      this.swingingBells.push({ node: bell, phase: idx * 0.9, amp: p.amp });
    });

    // Hanging golden bells + red holiday bows on every pathway streetlamp post!
    LAMP_POSITIONS.forEach(([lx, lz], idx) => {
      const bracket = new THREE.Group();
      bracket.position.set(lx, 3.35, lz);
      const faceCenterAngle = Math.atan2(-lx, -lz);
      bracket.rotation.y = faceCenterAngle;

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.42), this.goldMat);
      arm.position.set(0, 0.04, 0.2);
      bracket.add(arm);

      const lampBell = this.createBellCluster(0.68, false);
      lampBell.position.set(0, 0.02, 0.36);
      bracket.add(lampBell);
      this.swingingBells.push({ node: lampBell, phase: idx * 1.15 + 0.5, amp: 0.15 });

      this.group.add(bracket);
    });
  }

  private createWreath(radius = 0.55): THREE.Group {
    const wreath = new THREE.Group();

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, radius * 0.26, 10, 22),
      this.pineMat,
    );
    wreath.add(ring);

    // Decorative berries & mini gold baubles around the wreath
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.11, 7, 7),
        i % 2 === 0 ? this.berryRedMat : this.goldMat,
      );
      dot.position.set(Math.cos(a) * radius, Math.sin(a) * radius, radius * 0.22);
      wreath.add(dot);
    }

    // Crimson ribbon bow at bottom of wreath
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.24, radius * 0.08, 6, 12),
        this.redRibbonMat,
      );
      wing.position.set(side * radius * 0.22, -radius * 0.92, radius * 0.24);
      wing.rotation.z = side * 0.35;
      wreath.add(wing);

      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 0.14, radius * 0.45, 0.04),
        this.redRibbonMat,
      );
      tail.position.set(side * radius * 0.15, -radius * 1.24, radius * 0.22);
      tail.rotation.z = side * 0.2;
      wreath.add(tail);
    }

    return wreath;
  }

  private createGarlandSpan(start: THREE.Vector3, end: THREE.Vector3, sag = 0.45): THREE.Group {
    const g = new THREE.Group();
    const mid = start.clone().lerp(end, 0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

    const pineRope = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 18, 0.11, 7, false),
      this.pineDarkMat,
    );
    g.add(pineRope);

    // Twinkling lights along the draped pine garland
    const bulbCount = 7;
    for (let i = 1; i < bulbCount; i++) {
      const pt = curve.getPoint(i / bulbCount);
      const bulb = new THREE.Mesh(
        this.bulbGeo,
        this.twinkleLightMats[i % this.twinkleLightMats.length].mat,
      );
      bulb.position.set(pt.x, pt.y - 0.1, pt.z);
      g.add(bulb);
    }

    return g;
  }

  private buildWreathsAndGarlands(): void {
    // Romantic House doorway hero wreath + two front window wreaths
    const doorWreath = this.createWreath(0.62);
    doorWreath.position.set(0, 4.72, -7.52);
    this.group.add(doorWreath);

    for (const wx of [-6.4, 6.4]) {
      const winWreath = this.createWreath(0.42);
      winWreath.position.set(wx, 4.18, -7.48);
      this.group.add(winWreath);
    }

    // Coffee Shop & Fun Fair Ticket Booth wreaths
    const cafeWreath = this.createWreath(0.54);
    cafeWreath.position.set(-24.48, 4.18, -3.0);
    cafeWreath.rotation.y = Math.PI / 2;
    this.group.add(cafeWreath);

    const fairWreath = this.createWreath(0.48);
    fairWreath.position.set(13.8, 2.38, -21.52);
    this.group.add(fairWreath);

    // Sweeping pine garlands along Romantic House front facade
    this.group.add(
      this.createGarlandSpan(
        new THREE.Vector3(-9.8, 5.2, -7.42),
        new THREE.Vector3(-2.5, 5.2, -7.42),
        0.55,
      ),
    );
    this.group.add(
      this.createGarlandSpan(
        new THREE.Vector3(2.5, 5.2, -7.42),
        new THREE.Vector3(9.8, 5.2, -7.42),
        0.55,
      ),
    );
    this.group.add(
      this.createGarlandSpan(
        new THREE.Vector3(-2.5, 3.85, -7.42),
        new THREE.Vector3(2.5, 3.85, -7.42),
        0.28,
      ),
    );

    // Draped garlands between Love Garden Gazebo columns
    const gzCorners = [
      new THREE.Vector3(20.9, 3.9, -6.1),
      new THREE.Vector3(29.1, 3.9, -6.1),
      new THREE.Vector3(29.1, 3.9, 2.1),
      new THREE.Vector3(20.9, 3.9, 2.1),
    ];
    for (let i = 0; i < 4; i++) {
      this.group.add(this.createGarlandSpan(gzCorners[i], gzCorners[(i + 1) % 4], 0.5));
    }
  }

  private buildSnowmen(isSoftwareGl: boolean): void {
    const coalMat = new THREE.MeshStandardMaterial({ color: '#1b1822', roughness: 0.4 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6 });
    const twigMat = new THREE.MeshStandardMaterial({ color: '#5c3c27', roughness: 0.9 });
    const scarfColors = ['#d62839', '#1f7a4c', '#2563eb'];

    CHRISTMAS_SNOWMAN_POSITIONS.forEach((cfg, idx) => {
      const man = new THREE.Group();
      man.position.set(cfg.x, 0, cfg.z);
      man.rotation.y = cfg.rotY;

      // 3 Stacked snow spheres (bottom-center grounded)
      const base = new THREE.Mesh(new THREE.SphereGeometry(0.56, 16, 14), this.snowMat);
      base.position.y = 0.48;
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = true;
      man.add(base);

      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.41, 14, 12), this.snowMat);
      torso.position.y = 1.18;
      torso.castShadow = !isSoftwareGl;
      man.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 12), this.snowMat);
      head.position.y = 1.72;
      head.castShadow = !isSoftwareGl;
      man.add(head);

      // Coal eyes, smile dots, and torso buttons
      for (const sx of [-0.09, 0.09]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), coalMat);
        eye.position.set(sx, 1.78, 0.26);
        man.add(eye);
      }
      for (let i = -2; i <= 2; i++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), coalMat);
        dot.position.set(i * 0.045, 1.63 + Math.abs(i) * 0.015, 0.27);
        man.add(dot);
      }
      for (let b = 0; b < 3; b++) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), coalMat);
        btn.position.set(0, 1.0 + b * 0.16, 0.39 - Math.abs(b - 1) * 0.02);
        man.add(btn);
      }

      // Orange carrot nose
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.24, 8), carrotMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 1.72, 0.37);
      man.add(nose);

      // Cozy knitted scarf + hanging scarf tail
      const scarfMat = new THREE.MeshStandardMaterial({
        color: scarfColors[idx % scarfColors.length],
        roughness: 0.85,
      });
      const neckScarf = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.065, 8, 18), scarfMat);
      neckScarf.rotation.x = Math.PI / 2;
      neckScarf.position.y = 1.48;
      man.add(neckScarf);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, 0.05), scarfMat);
      tail.position.set(0.18, 1.32, 0.24);
      tail.rotation.z = -0.22;
      man.add(tail);

      // Classic Top Hat with red band
      const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16), coalMat);
      hatBrim.position.y = 1.98;
      man.add(hatBrim);

      const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.34, 14), coalMat);
      hatCrown.position.y = 2.16;
      man.add(hatCrown);

      const hatBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.236, 0.236, 0.07, 14),
        this.redRibbonMat,
      );
      hatBand.position.y = 2.04;
      man.add(hatBand);

      // Cheerful raised twig arms
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.72, 6), twigMat);
        arm.position.set(side * 0.56, 1.32, 0.04);
        arm.rotation.z = -side * 1.05;
        man.add(arm);

        const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.22, 5), twigMat);
        twig.position.set(side * 0.8, 1.5, 0.04);
        twig.rotation.z = -side * 0.45;
        man.add(twig);
      }

      this.group.add(man);
    });
  }

  private buildCandyCanes(isSoftwareGl: boolean): void {
    // Reusable curved peppermint candy cane hook geometry (bottom at y = 0)
    const canePts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1.25, 0),
      new THREE.Vector3(0.05, 1.58, 0),
      new THREE.Vector3(0.26, 1.72, 0),
      new THREE.Vector3(0.45, 1.56, 0),
      new THREE.Vector3(0.47, 1.32, 0),
    ];
    const caneGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(canePts), 24, 0.075, 10, false);

    const placements: Array<{ x: number; z: number; rotY: number; scale: number }> = [
      // Flanking Romantic House steps
      { x: -3.75, z: -6.35, rotY: 0, scale: 0.95 },
      { x: 3.75, z: -6.35, rotY: Math.PI, scale: 0.95 },
      // Lining Courtyard-to-Beach walkway
      { x: -2.85, z: 10.6, rotY: 0, scale: 1.0 },
      { x: 2.85, z: 10.6, rotY: Math.PI, scale: 1.0 },
      { x: -2.85, z: 15.2, rotY: 0, scale: 1.0 },
      { x: 2.85, z: 15.2, rotY: Math.PI, scale: 1.0 },
      // Fun Fair entrance accent candy canes
      { x: 19.6, z: -18.2, rotY: -0.6, scale: 1.05 },
      { x: 15.2, z: -15.6, rotY: 2.4, scale: 1.05 },
    ];

    for (const p of placements) {
      const holder = new THREE.Group();
      holder.position.set(p.x, 0, p.z);
      holder.rotation.y = p.rotY;
      holder.scale.setScalar(p.scale);

      const cane = new THREE.Mesh(caneGeo, this.candyCaneMat);
      cane.castShadow = !isSoftwareGl;
      holder.add(cane);

      // Small red bow tied on the candy cane shaft
      const bow = new THREE.Mesh(
        new THREE.TorusGeometry(0.11, 0.032, 6, 12),
        this.redRibbonMat,
      );
      bow.position.set(0, 1.05, 0.07);
      holder.add(bow);

      this.group.add(holder);
    }
  }

  private buildSantasSleigh(isSoftwareGl: boolean): void {
    const sleigh = new THREE.Group();
    sleigh.position.set(CHRISTMAS_SLEIGH_POS.x, CHRISTMAS_SLEIGH_POS.y, CHRISTMAS_SLEIGH_POS.z);
    sleigh.rotation.y = CHRISTMAS_SLEIGH_POS.rotY;

    const crimsonMat = new THREE.MeshStandardMaterial({
      color: '#b91c2c',
      roughness: 0.34,
      metalness: 0.18,
    });
    const seatMat = new THREE.MeshStandardMaterial({
      color: '#166534',
      roughness: 0.82,
    });
    const sackMat = new THREE.MeshStandardMaterial({
      color: '#9a202c',
      roughness: 0.85,
    });

    // Twin curved golden sleigh runners
    const runnerPts = [
      new THREE.Vector3(-1.35, 0.12, 0),
      new THREE.Vector3(0.0, 0.08, 0),
      new THREE.Vector3(1.15, 0.12, 0),
      new THREE.Vector3(1.52, 0.42, 0),
      new THREE.Vector3(1.42, 0.72, 0),
    ];
    const runnerGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(runnerPts), 22, 0.055, 8, false);

    for (const sz of [-0.62, 0.62]) {
      const runner = new THREE.Mesh(runnerGeo, this.goldMat);
      runner.position.z = sz;
      runner.castShadow = !isSoftwareGl;
      sleigh.add(runner);

      for (const sx of [-0.85, 0.0, 0.82]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 6), this.goldMat);
        strut.position.set(sx, 0.26, sz);
        sleigh.add(strut);
      }
    }

    // Sleigh floor & crimson side panels + high curved back
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.16, 1.32), crimsonMat);
    floor.position.set(-0.05, 0.44, 0);
    floor.castShadow = !isSoftwareGl;
    sleigh.add(floor);

    for (const sz of [-0.62, 0.62]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.66, 0.1), crimsonMat);
      side.position.set(-0.1, 0.8, sz);
      side.castShadow = !isSoftwareGl;
      sleigh.add(side);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.09, 0.14), this.goldMat);
      trim.position.set(-0.1, 1.15, sz);
      sleigh.add(trim);
    }

    const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.96, 1.34), crimsonMat);
    backRest.position.set(-1.14, 0.94, 0);
    backRest.rotation.z = 0.18;
    sleigh.add(backRest);

    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 1.32), crimsonMat);
    dash.position.set(1.02, 0.78, 0);
    dash.rotation.z = -0.25;
    sleigh.add(dash);

    // Cozy emerald bench seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.28, 1.12), seatMat);
    seat.position.set(0.35, 0.65, 0);
    sleigh.add(seat);

    // Overflowing Santa Toy Sack + Wrapped Gifts stacked inside the sleigh
    const sack = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 1), sackMat);
    sack.scale.set(1.05, 1.12, 0.96);
    sack.position.set(-0.55, 1.0, -0.14);
    sack.castShadow = !isSoftwareGl;
    sleigh.add(sack);

    const sackTie = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 12), this.goldMat);
    sackTie.rotation.x = Math.PI / 2;
    sackTie.position.set(-0.55, 1.48, -0.14);
    sleigh.add(sackTie);

    const g1 = this.createGiftBox(0.38, 0.34, 0.38, 1, isSoftwareGl);
    g1.position.set(-0.42, 0.52, 0.32);
    g1.rotation.y = 0.25;
    sleigh.add(g1);

    const g2 = this.createGiftBox(0.32, 0.28, 0.32, 4, isSoftwareGl);
    g2.position.set(-0.5, 0.86, 0.28);
    g2.rotation.y = -0.35;
    sleigh.add(g2);

    // Glowing front sleigh brass lantern
    const lantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({
        color: '#fff4c2',
        emissive: '#ffbb33',
        emissiveIntensity: 2.2,
      }),
    );
    lantern.position.set(1.22, 1.06, 0);
    sleigh.add(lantern);

    // Extra gifts resting beside the sleigh on the snowy grass
    const sideGift = this.createGiftBox(0.42, 0.34, 0.42, 0, isSoftwareGl);
    sideGift.position.set(0.85, 0, 1.02);
    sideGift.rotation.y = 0.6;
    sleigh.add(sideGift);

    this.group.add(sleigh);
  }

  private buildHouseChristmasFireplace(): void {
    const fp = new THREE.Group();
    fp.position.set(CHRISTMAS_FIREPLACE_POS.x, CHRISTMAS_FIREPLACE_POS.y, CHRISTMAS_FIREPLACE_POS.z);

    const brickMat = new THREE.MeshStandardMaterial({ color: '#8f3b32', roughness: 0.88 });
    const mantelMat = new THREE.MeshStandardMaterial({ color: '#5b3421', roughness: 0.62 });
    const hearthMat = new THREE.MeshStandardMaterial({ color: '#2b2024', roughness: 0.9 });

    // Chimney surround & firebox
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.05, 0.95), brickMat);
    base.position.y = 1.02;
    fp.add(base);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.1, 0.78), brickMat);
    chimney.position.y = 3.55;
    fp.add(chimney);

    const opening = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.15, 0.45), hearthMat);
    opening.position.set(0, 0.65, 0.34);
    fp.add(opening);

    // Warm wooden mantel shelf
    const mantel = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.22, 1.18), mantelMat);
    mantel.position.set(0, 2.14, 0.08);
    fp.add(mantel);

    // Glowing fire logs & flickering flame
    const flameMat = new THREE.MeshStandardMaterial({
      color: '#ff9a3c',
      emissive: '#ff5a14',
      emissiveIntensity: 2.6,
    });
    this.fireplaceFlame = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 8), flameMat);
    this.fireplaceFlame.position.set(0, 0.56, 0.42);
    fp.add(this.fireplaceFlame);

    this.fireplaceLight = new THREE.PointLight('#ff8f3a', 6.2, 12, 1.6);
    this.fireplaceLight.position.set(0, 1.0, 1.0);
    fp.add(this.fireplaceLight);

    // Pine garland + 4 hanging red-and-white Christmas stockings on the mantel!
    fp.add(
      this.createGarlandSpan(
        new THREE.Vector3(-1.45, 2.24, 0.64),
        new THREE.Vector3(1.45, 2.24, 0.64),
        0.22,
      ),
    );

    const cuffMat = this.snowMat;
    for (let i = 0; i < 4; i++) {
      const sx = -1.05 + i * 0.7;
      const sock = new THREE.Group();
      sock.position.set(sx, 1.88, 0.66);

      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.14), cuffMat);
      cuff.position.y = 0.14;
      sock.add(cuff);

      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.34, 0.12),
        i % 2 === 0 ? this.redRibbonMat : this.hollyGreenMat,
      );
      leg.position.y = -0.06;
      sock.add(leg);

      const toe = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        i % 2 === 0 ? this.redRibbonMat : this.hollyGreenMat,
      );
      toe.scale.set(1.3, 0.85, 0.9);
      toe.position.set(0.08, -0.22, 0);
      sock.add(toe);

      fp.add(sock);
    }

    // Wreath centered above the fireplace mantel
    const hearthWreath = this.createWreath(0.48);
    hearthWreath.position.set(0, 3.05, 0.44);
    fp.add(hearthWreath);

    this.group.add(fp);
  }

  private buildSnowfall(isSoftwareGl: boolean): void {
    const count = this.snowBaseCount;
    const positions = new Float32Array(count * 3);
    this.snowVelocities = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = ((i * 59) % 92) - 46;
      positions[i * 3 + 1] = ((i * 23) % 240) / 10;
      positions[i * 3 + 2] = ((i * 73) % 86) - 38;

      this.snowVelocities[i * 3] = 1.15 + (i % 7) * 0.22; // gentle downward speed
      this.snowVelocities[i * 3 + 1] = 0.45 + (i % 5) * 0.18; // soft wind sway
      this.snowVelocities[i * 3 + 2] = i * 0.73; // phase offset
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.activeSnowCount = isSoftwareGl ? 240 : count;
    geo.setDrawRange(0, this.activeSnowCount);

    const snowTex = createSnowflakeTexture();
    const mat = new THREE.PointsMaterial({
      color: '#ffffff',
      map: snowTex,
      size: 0.34,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.group.add(this.snowPoints);
  }
}
