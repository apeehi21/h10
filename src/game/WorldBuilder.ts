import * as THREE from 'three';
import type { GraphicsQuality } from '../types/game.ts';
import type { ProceduralTextureSet } from './textures.ts';
import { ChristmasThemeBuilder } from './ChristmasThemeBuilder.ts';
import {
  DOG_POS,
  FERRIS_CABIN_COUNT,
  FERRIS_CENTER,
  FERRIS_RADIUS,
  LAMP_POSITIONS,
  ROCK_POSITIONS,
  SIGNPOST_POS,
  SMALL_STONE_POSITIONS,
  TREE_POSITIONS,
} from './WorldData.ts';

interface FireworkBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  lifetime: number;
}

export class WorldBuilder {
  readonly group = new THREE.Group();
  wheelAngle = 0;

  private oceanMesh!: THREE.Mesh;
  private oceanBaseY!: Float32Array;
  private ferrisWheelGroup!: THREE.Group;
  private ferrisCabins: THREE.Group[] = [];
  private fireflyPoints!: THREE.Points;
  private fireflyBase!: Float32Array;
  private gazeboLightNodes: THREE.PointLight[] = [];
  private gazeboBulbMeshes: THREE.Mesh[] = [];
  private campfireLight!: THREE.PointLight;
  private campfireFlame!: THREE.Mesh;
  private fireworks: FireworkBurst[] = [];
  private porchSwingSeat!: THREE.Group;
  private moonLight!: THREE.DirectionalLight;
  private sceneFog: THREE.FogExp2 | null = null;
  private graphicsQuality: GraphicsQuality = 'high';
  private updateFrameCount = 0;
  private christmasTheme!: ChristmasThemeBuilder;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    isSoftwareGl: boolean,
  ) {
    this.buildSkyAndLighting(scene, isSoftwareGl);
    this.buildTerrainAndPathways(textures);
    this.buildRomanticHouse(textures);
    this.buildCoffeeShop(textures);
    this.buildMoonlightBeach(textures);
    this.buildLoveGarden(textures);
    this.buildFunFair(textures);
    this.buildTreesAndLampPosts(isSoftwareGl);
    this.buildRocks(isSoftwareGl);
    this.buildAmbientParticles(isSoftwareGl);

    this.christmasTheme = new ChristmasThemeBuilder(isSoftwareGl);
    this.group.add(this.christmasTheme.group);

    scene.add(this.group);
  }

  setGraphicsQuality(quality: GraphicsQuality, isSoftwareGl: boolean): void {
    this.graphicsQuality = quality;
    const shadowsEnabled = !isSoftwareGl && quality !== 'low';
    this.moonLight.castShadow = shadowsEnabled;

    const targetShadowSize = quality === 'high' ? 1024 : 512;
    if (
      shadowsEnabled &&
      (this.moonLight.shadow.mapSize.x !== targetShadowSize ||
        this.moonLight.shadow.mapSize.y !== targetShadowSize)
    ) {
      this.moonLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.moonLight.shadow.map) {
        this.moonLight.shadow.map.dispose();
        this.moonLight.shadow.map = null;
      }
      this.moonLight.shadow.needsUpdate = true;
    }

    this.fireflyPoints.visible =
      quality === 'high' || (quality === 'medium' && !isSoftwareGl);
    this.christmasTheme?.setGraphicsQuality(quality, isSoftwareGl);

    if (this.sceneFog) {
      this.sceneFog.density =
        quality === 'low' ? 0.0095 : quality === 'medium' ? 0.008 : 0.0072;
    }
  }

  setGazeboLights(on: boolean): void {
    for (const light of this.gazeboLightNodes) {
      light.intensity = on ? 6.5 : 0.4;
    }
    for (const bulb of this.gazeboBulbMeshes) {
      const mat = bulb.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = on ? 2.2 : 0.1;
    }
  }

  spawnFireworkBurst(x: number, y: number, z: number): void {
    const count = 90;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color('#ffd166'),
      new THREE.Color('#ef4444'),
      new THREE.Color('#22c55e'),
      new THREE.Color('#e0f2fe'),
      new THREE.Color('#fbbf24'),
      new THREE.Color('#f472b6'),
    ];
    const baseColor = palette[Math.floor(Math.random() * palette.length)];
    const secondaryColor = palette[(Math.floor(Math.random() * palette.length) + 1) % palette.length];

    for (let i = 0; i < count; i++) {
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 3.5 + Math.random() * 5.2;
      velocities[i * 3] = Math.sin(phi) * Math.cos(theta) * speed;
      velocities[i * 3 + 1] = Math.cos(phi) * speed + 1.5;
      velocities[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;

      const col = i % 2 === 0 ? baseColor : secondaryColor;
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const points = new THREE.Points(geo, mat);
    this.group.add(points);
    this.fireworks.push({
      points,
      velocities,
      age: 0,
      lifetime: 2.3,
    });
  }

  update(delta: number, elapsed: number): void {
    // 1. Rotate Ferris Wheel smoothly & keep cabins upright
    this.wheelAngle += delta * 0.24;
    if (this.ferrisWheelGroup) {
      this.ferrisWheelGroup.rotation.z = this.wheelAngle;
      for (const cabin of this.ferrisCabins) {
        cabin.rotation.z = -this.wheelAngle;
      }
    }

    // 2. Gentle porch swing sway
    if (this.porchSwingSeat) {
      this.porchSwingSeat.rotation.x = Math.sin(elapsed * 1.45) * 0.08;
    }

    // 3. Moonlight ocean waves (throttled on Low/Medium quality for real CPU/GPU savings)
    this.updateFrameCount = (this.updateFrameCount + 1) % 60;
    const waveStride =
      this.graphicsQuality === 'low' ? 3 : this.graphicsQuality === 'medium' ? 2 : 1;
    if (this.oceanMesh && this.updateFrameCount % waveStride === 0) {
      const pos = this.oceanMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        const wave =
          Math.sin(vx * 0.16 + elapsed * 1.4) * 0.14 +
          Math.cos(vz * 0.22 + elapsed * 1.1) * 0.11;
        pos.setY(i, this.oceanBaseY[i] + wave);
      }
      pos.needsUpdate = true;
    }

    // 4. Campfire warm flicker
    if (this.campfireLight && this.campfireFlame) {
      this.campfireLight.intensity = 7.5 + Math.sin(elapsed * 9.5) * 1.4 + Math.cos(elapsed * 15) * 0.7;
      this.campfireFlame.scale.y = 0.92 + Math.sin(elapsed * 11) * 0.16;
    }

    // 5. Drifting fireflies
    if (this.fireflyPoints && this.fireflyPoints.visible) {
      const pos = this.fireflyPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = this.fireflyBase[i * 3];
        const by = this.fireflyBase[i * 3 + 1];
        const bz = this.fireflyBase[i * 3 + 2];
        pos.setXYZ(
          i,
          bx + Math.sin(elapsed * 0.7 + i) * 0.7,
          by + Math.sin(elapsed * 1.1 + i * 1.7) * 0.35,
          bz + Math.cos(elapsed * 0.65 + i) * 0.7,
        );
      }
      pos.needsUpdate = true;
    }

    // 6. Active fireworks bursts
    for (let idx = this.fireworks.length - 1; idx >= 0; idx--) {
      const fw = this.fireworks[idx];
      fw.age += delta;
      if (fw.age >= fw.lifetime) {
        this.group.remove(fw.points);
        fw.points.geometry.dispose();
        (fw.points.material as THREE.Material).dispose();
        this.fireworks.splice(idx, 1);
        continue;
      }

      const pos = fw.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        fw.velocities[i * 3 + 1] -= 4.2 * delta; // gravity
        fw.velocities[i * 3] *= 0.985;
        fw.velocities[i * 3 + 2] *= 0.985;
        pos.setXYZ(
          i,
          pos.getX(i) + fw.velocities[i * 3] * delta,
          pos.getY(i) + fw.velocities[i * 3 + 1] * delta,
          pos.getZ(i) + fw.velocities[i * 3 + 2] * delta,
        );
      }
      pos.needsUpdate = true;
      (fw.points.material as THREE.PointsMaterial).opacity = Math.max(
        0,
        1 - fw.age / fw.lifetime,
      );
    }

    // 7. Animated Christmas bells, rotating tree stars, twinkling bulbs & falling snow
    this.christmasTheme?.update(delta, elapsed);
  }

  private buildSkyAndLighting(scene: THREE.Scene, isSoftwareGl: boolean): void {
    // Rich starlit twilight sky inspired by the reference video
    scene.background = new THREE.Color('#272452');
    this.sceneFog = new THREE.FogExp2('#272452', 0.0072);
    scene.fog = this.sceneFog;

    // Sky dome gradient
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 32;
    skyCanvas.height = 256;
    const ctx = skyCanvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#141332');
    grad.addColorStop(0.45, '#2b285e');
    grad.addColorStop(0.75, '#473e7c');
    grad.addColorStop(1.0, '#272452');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 256);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(210, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    );
    this.group.add(skyDome);

    // Glowing Full Moon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(6.5, 24, 18),
      new THREE.MeshBasicMaterial({ color: '#fff6da', fog: false }),
    );
    moon.position.set(42, 68, -95);
    this.group.add(moon);

    // Instanced twinkling stars
    const starCount = 340;
    const starGeo = new THREE.SphereGeometry(0.28, 6, 6);
    const starMat = new THREE.MeshBasicMaterial({ color: '#fff8dc', fog: false });
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < starCount; i++) {
      const theta = (i * 137.5 * Math.PI) / 180;
      const phi = Math.acos(0.18 + ((i * 29) % 82) / 100);
      const r = 175;
      dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta),
      );
      const s = 0.55 + (i % 5) * 0.25;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
    }
    stars.computeBoundingSphere();
    this.group.add(stars);

    // Balanced warm/cool lighting rig (1 shadow caster for crisp mobile performance)
    const hemi = new THREE.HemisphereLight('#9097e8', '#4d3a2f', 0.95);
    scene.add(hemi);

    this.moonLight = new THREE.DirectionalLight('#ffdca8', 1.35);
    this.moonLight.position.set(28, 46, 26);
    this.moonLight.castShadow = !isSoftwareGl;
    this.moonLight.shadow.mapSize.set(1024, 1024);
    this.moonLight.shadow.camera.near = 5;
    this.moonLight.shadow.camera.far = 135;
    this.moonLight.shadow.camera.left = -45;
    this.moonLight.shadow.camera.right = 45;
    this.moonLight.shadow.camera.top = 45;
    this.moonLight.shadow.camera.bottom = -45;
    this.moonLight.shadow.bias = -0.0005;
    this.moonLight.shadow.normalBias = 0.02;
    scene.add(this.moonLight);

    const rimLight = new THREE.DirectionalLight('#8ea8ff', 0.55);
    rimLight.position.set(-34, 22, -36);
    scene.add(rimLight);
  }

  private buildTerrainAndPathways(textures: ProceduralTextureSet): void {
    // Extended meadow ground (beyond playable perimeter to meet horizon fog naturally)
    const meadow = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({
        map: textures.meadowGrass,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );
    meadow.rotation.x = -Math.PI / 2;
    meadow.position.y = -0.02;
    meadow.receiveShadow = true;
    this.group.add(meadow);

    // Central Starlight Courtyard (warm terracotta stone tiles)
    const courtyard = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.08, 17),
      new THREE.MeshStandardMaterial({
        map: textures.courtyardStone,
        roughness: 0.78,
        metalness: 0.05,
      }),
    );
    courtyard.position.set(0, -0.02, 1.5);
    courtyard.receiveShadow = true;
    this.group.add(courtyard);

    // Connecting Cobblestone Pathways between all 5 locations
    const pathMat = new THREE.MeshStandardMaterial({
      map: textures.walkwayCobble,
      roughness: 0.85,
      metalness: 0.04,
    });

    const addPath = (x: number, z: number, w: number, d: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), pathMat);
      mesh.position.set(x, -0.015, z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    };

    // West path -> Coffee Shop
    addPath(-16, -2, 14, 4.4);
    // East path -> Love Garden
    addPath(16, -2, 14, 4.4);
    // South path -> Moonlight Beach
    addPath(0, 15.5, 4.6, 13);
    // Northeast path -> Fun Fair
    addPath(17, -14.5, 4.4, 18);
    addPath(12, -14, 12, 3.8);

    // Low stylized distant hills along northern & western horizon for natural framing
    const hillMat = new THREE.MeshStandardMaterial({ color: '#1f393c', roughness: 0.95 });
    const hillCoords: Array<[number, number, number, number]> = [
      [-68, -68, 34, 15],
      [-22, -78, 40, 18],
      [35, -80, 38, 16],
      [78, -50, 34, 15],
      [-80, -10, 30, 12],
      [82, 10, 32, 13],
    ];
    for (const [hx, hz, hr, hh] of hillCoords) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(hr, hh, 10), hillMat);
      hill.position.set(hx, hh / 2 - 1, hz);
      this.group.add(hill);
    }

    // Courtyard directional wooden signpost
    const postGroup = new THREE.Group();
    postGroup.position.set(SIGNPOST_POS.x, 0, SIGNPOST_POS.z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.12, 2.8, 10),
      new THREE.MeshStandardMaterial({ color: '#5c3c27', roughness: 0.85 }),
    );
    pole.position.y = 1.4;
    pole.castShadow = true;
    postGroup.add(pole);

    const signColors = ['#d98952', '#e0a958', '#689f8e', '#c96f8f'];
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.24, 0.08),
        new THREE.MeshStandardMaterial({ color: signColors[i], roughness: 0.7 }),
      );
      plank.position.set(i % 2 === 0 ? 0.45 : -0.45, 2.35 - i * 0.3, 0);
      plank.rotation.y = (i - 1.5) * 0.45;
      postGroup.add(plank);
    }
    this.group.add(postGroup);

    // Courtyard Firework Launcher stand (matching reference video rocket moment!)
    this.buildFireworkStand(7.6, 0, 5.2);

    // Cute Shiba-like courtyard puppy prop sitting by the house steps (inspired by reference video)
    this.buildCuteDogProp(DOG_POS.x, DOG_POS.y, DOG_POS.z);
  }

  private buildRomanticHouse(textures: ProceduralTextureSet): void {
    const house = new THREE.Group();
    house.position.set(0, 0, -14);

    const wallMat = new THREE.MeshStandardMaterial({
      map: textures.terracottaWall,
      roughness: 0.82,
      metalness: 0.03,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#f7ebd6',
      roughness: 0.65,
      metalness: 0.04,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      map: textures.warmWood,
      roughness: 0.62,
      metalness: 0.06,
    });
    const glowWinMat = new THREE.MeshStandardMaterial({
      color: '#ffdf9e',
      emissive: '#ffb84d',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    // Raised house interior floor + warm front steps
    const floor = new THREE.Mesh(new THREE.BoxGeometry(21, 0.22, 13.5), floorMat);
    floor.position.set(0, 0.08, 0);
    floor.receiveShadow = true;
    house.add(floor);

    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 1.4), trimMat);
    step1.position.set(0, 0.07, 7.1);
    step1.receiveShadow = true;
    house.add(step1);

    // Walls (with wide open entrance doorway in center front!)
    const wallH = 5.4;
    const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(8.3, wallH, 0.8), wallMat);
    frontLeft.position.set(-6.35, wallH / 2 + 0.15, 6.0);
    frontLeft.castShadow = true;
    frontLeft.receiveShadow = true;
    house.add(frontLeft);

    const frontRight = new THREE.Mesh(new THREE.BoxGeometry(8.3, wallH, 0.8), wallMat);
    frontRight.position.set(6.35, wallH / 2 + 0.15, 6.0);
    frontRight.castShadow = true;
    frontRight.receiveShadow = true;
    house.add(frontRight);

    const doorHeader = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.7, 0.85), wallMat);
    doorHeader.position.set(0, wallH - 0.7, 6.0);
    house.add(doorHeader);

    // Cream ornamental doorway arch frame
    const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.28, 1.05), trimMat);
    doorFrameTop.position.set(0, 3.85, 6.0);
    house.add(doorFrameTop);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(21, wallH, 0.8), wallMat);
    backWall.position.set(0, wallH / 2 + 0.15, -6.0);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    house.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, wallH, 12.6), wallMat);
    leftWall.position.set(-10.1, wallH / 2 + 0.15, 0);
    leftWall.castShadow = true;
    house.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.8, wallH, 12.6), wallMat);
    rightWall.position.set(10.1, wallH / 2 + 0.15, 0);
    rightWall.castShadow = true;
    house.add(rightWall);

    // Roof terrace parapet with ornamental scalloped trim & warm roofline bulbs
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(21.6, 0.4, 13.2), trimMat);
    roofSlab.position.set(0, wallH + 0.35, 0);
    roofSlab.castShadow = true;
    house.add(roofSlab);

    const parapetFront = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.75, 0.45), wallMat);
    parapetFront.position.set(0, wallH + 0.9, 6.2);
    house.add(parapetFront);

    // Glowing windows on front facade
    for (const wx of [-6.4, 6.4]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.7, 0.22), trimMat);
      frame.position.set(wx, 2.75, 6.42);
      house.add(frame);

      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.26), glowWinMat);
      pane.position.set(wx, 2.75, 6.44);
      house.add(pane);
    }

    // Soft winter snow blanket resting on front roof parapet
    const houseSnowCap = new THREE.Mesh(
      new THREE.BoxGeometry(21.65, 0.16, 0.56),
      new THREE.MeshStandardMaterial({ color: '#eef5ff', roughness: 0.88 }),
    );
    houseSnowCap.position.set(0, wallH + 1.32, 6.2);
    house.add(houseSnowCap);

    // Festive multicolor Christmas string lights along the front roofline
    const bulbGeo = new THREE.SphereGeometry(0.115, 8, 8);
    const xmasBulbMats = [
      new THREE.MeshStandardMaterial({ color: '#fff4c2', emissive: '#ffbe4d', emissiveIntensity: 2.3 }),
      new THREE.MeshStandardMaterial({ color: '#fecdd3', emissive: '#ef4444', emissiveIntensity: 2.2 }),
      new THREE.MeshStandardMaterial({ color: '#bbf7d0', emissive: '#22c55e', emissiveIntensity: 2.1 }),
      new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#60a5fa', emissiveIntensity: 2.1 }),
    ];
    for (let i = -9; i <= 9; i++) {
      const sag = Math.abs(Math.sin(i * 0.45)) * 0.35;
      const bulb = new THREE.Mesh(bulbGeo, xmasBulbMats[(i + 9) % xmasBulbMats.length]);
      bulb.position.set(i * 1.05, wallH + 0.15 - sag, 6.55);
      house.add(bulb);
    }

    // Warm interior chandelier glow
    const indoorLight = new THREE.PointLight('#ffbe6b', 9.5, 22, 1.6);
    indoorLight.position.set(0, 4.3, 0);
    house.add(indoorLight);

    // Decorative floor rug / rangoli medallion inside entryway
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.1, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: '#d9534f', roughness: 0.9 }),
    );
    rug.position.set(0, 0.21, 3.0);
    house.add(rug);

    const rugInner = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 0.04, 20),
      new THREE.MeshStandardMaterial({ color: '#f6c453', roughness: 0.85 }),
    );
    rugInner.position.set(0, 0.215, 3.0);
    house.add(rugInner);

    // Interior Dining Table + 2 Wooden Chairs
    const tableTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.14, 1.5),
      new THREE.MeshStandardMaterial({ color: '#6f422a', roughness: 0.55 }),
    );
    tableTop.position.set(0, 0.96, 0);
    tableTop.castShadow = true;
    house.add(tableTop);

    for (const [lx, lz] of [[-1.1, -0.6], [1.1, -0.6], [-1.1, 0.6], [1.1, 0.6]]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8),
        new THREE.MeshStandardMaterial({ color: '#522f1c', roughness: 0.7 }),
      );
      leg.position.set(lx, 0.52, lz);
      house.add(leg);
    }

    // Candle centerpiece on table
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 0.26, 10),
      new THREE.MeshStandardMaterial({ color: '#fff7e6', emissive: '#ffaa33', emissiveIntensity: 0.8 }),
    );
    candle.position.set(0, 1.15, 0);
    house.add(candle);

    this.buildWoodenChair(house, -2.05, 0.18, 0, Math.PI / 2);
    this.buildWoodenChair(house, 2.05, 0.18, 0, -Math.PI / 2);

    // Cozy Sofa on left interior
    const sofaBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.45, 1.3),
      new THREE.MeshStandardMaterial({ color: '#b44e69', roughness: 0.82 }),
    );
    sofaBase.position.set(-6.4, 0.4, -3.2);
    house.add(sofaBase);
    const sofaBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.75, 0.3),
      new THREE.MeshStandardMaterial({ color: '#9c3e58', roughness: 0.82 }),
    );
    sofaBack.position.set(-6.4, 0.85, -3.72);
    house.add(sofaBack);

    // Cozy Bed on right interior
    const bedFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.6, 0.45, 2.7),
      new THREE.MeshStandardMaterial({ color: '#613c28', roughness: 0.65 }),
    );
    bedFrame.position.set(6.5, 0.4, -3.0);
    house.add(bedFrame);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(3.3, 0.32, 2.45),
      new THREE.MeshStandardMaterial({ color: '#f9f2e7', roughness: 0.85 }),
    );
    mattress.position.set(6.5, 0.72, -3.0);
    house.add(mattress);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.35, 2.48),
      new THREE.MeshStandardMaterial({ color: '#d87a8c', roughness: 0.88 }),
    );
    blanket.position.set(5.95, 0.73, -3.0);
    house.add(blanket);

    // Front Porch Wooden Swing (2-seater, inspired by the reference video!)
    const swingFrame = new THREE.Group();
    swingFrame.position.set(-6.25, 0, 8.2);
    const timberMat = new THREE.MeshStandardMaterial({ color: '#6b3f27', roughness: 0.72 });
    for (const sx of [-2.2, 2.2]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.1, 10), timberMat);
      post.position.set(sx, 1.55, 0);
      post.castShadow = true;
      swingFrame.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.2, 0.24), timberMat);
    beam.position.set(0, 3.05, 0);
    swingFrame.add(beam);

    // Hanging lantern above swing
    const swingLantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: '#ffe29a',
        emissive: '#ffaa33',
        emissiveIntensity: 2.0,
      }),
    );
    swingLantern.position.set(0, 2.55, 0);
    swingFrame.add(swingLantern);

    this.porchSwingSeat = new THREE.Group();
    this.porchSwingSeat.position.set(0, 2.95, 0);
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#d4b483', roughness: 0.9 });
    for (const rx of [-1.45, 1.45]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), ropeMat);
      rope.position.set(rx, -1.1, 0);
      this.porchSwingSeat.add(rope);
    }
    const benchPlank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 0.95), timberMat);
    benchPlank.position.set(0, -2.25, 0);
    benchPlank.castShadow = true;
    this.porchSwingSeat.add(benchPlank);

    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.12, 0.82),
      new THREE.MeshStandardMaterial({ color: '#e29058', roughness: 0.88 }),
    );
    cushion.position.set(0, -2.14, 0);
    this.porchSwingSeat.add(cushion);

    swingFrame.add(this.porchSwingSeat);
    house.add(swingFrame);

    this.group.add(house);
  }

  private buildCoffeeShop(textures: ProceduralTextureSet): void {
    const cafe = new THREE.Group();
    cafe.position.set(-28, 0, -3);

    // Patio deck
    const patio = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.12, 13),
      new THREE.MeshStandardMaterial({ map: textures.warmWood, roughness: 0.7 }),
    );
    patio.position.set(5.5, 0.04, 0);
    patio.receiveShadow = true;
    cafe.add(patio);

    // Main cozy café building
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(8.8, 4.6, 10.6),
      new THREE.MeshStandardMaterial({ color: '#7a4b3a', roughness: 0.82 }),
    );
    body.position.set(-1.0, 2.3, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    cafe.add(body);

    // Pitched warm roof + snowy winter frosting
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(9.6, 0.55, 11.4),
      new THREE.MeshStandardMaterial({ color: '#3b2833', roughness: 0.75 }),
    );
    roof.position.set(-1.0, 4.85, 0);
    roof.castShadow = true;
    cafe.add(roof);

    const cafeSnow = new THREE.Mesh(
      new THREE.BoxGeometry(9.75, 0.14, 11.55),
      new THREE.MeshStandardMaterial({ color: '#eef5ff', roughness: 0.88 }),
    );
    cafeSnow.position.set(-1.0, 5.18, 0);
    cafe.add(cafeSnow);

    // Striped awning facing east courtyard
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.18, 9.4),
      new THREE.MeshStandardMaterial({ map: textures.cafeAwning, roughness: 0.75 }),
    );
    awning.position.set(4.5, 3.4, 0);
    awning.rotation.z = -0.28;
    awning.castShadow = true;
    cafe.add(awning);

    // Warm glowing café window
    const windowMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.1, 6.2),
      new THREE.MeshStandardMaterial({
        color: '#ffe8b5',
        emissive: '#ffaf4a',
        emissiveIntensity: 1.35,
        roughness: 0.2,
      }),
    );
    windowMesh.position.set(3.45, 2.0, 0);
    cafe.add(windowMesh);

    // Espresso serving counter & coffee machine
    const counter = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.05, 4.8),
      new THREE.MeshStandardMaterial({ color: '#4d3024', roughness: 0.55 }),
    );
    counter.position.set(4.3, 0.58, 0);
    counter.castShadow = true;
    cafe.add(counter);

    const machine = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.65, 0.85),
      new THREE.MeshStandardMaterial({ color: '#d4dce6', roughness: 0.2, metalness: 0.85 }),
    );
    machine.position.set(4.2, 1.4, -0.8);
    cafe.add(machine);

    // Warm café patio light
    const cafeLight = new THREE.PointLight('#ffbb66', 9.0, 20, 1.6);
    cafeLight.position.set(6.5, 3.5, 0);
    cafe.add(cafeLight);

    // Outdoor bistro tables & chairs
    const bistroCoords: Array<[number, number]> = [
      [8.6, -2.0],
      [8.6, 4.0],
    ];
    for (const [bx, bz] of bistroCoords) {
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.75, 0.08, 18),
        new THREE.MeshStandardMaterial({ color: '#f3e7d5', roughness: 0.45 }),
      );
      top.position.set(bx, 0.92, bz);
      top.castShadow = true;
      cafe.add(top);

      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.28, 0.9, 12),
        new THREE.MeshStandardMaterial({ color: '#2b2530', roughness: 0.4, metalness: 0.6 }),
      );
      stand.position.set(bx, 0.46, bz);
      cafe.add(stand);

      // Steaming mug prop on table
      const mug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.065, 0.16, 10),
        new THREE.MeshStandardMaterial({ color: '#e6a563', roughness: 0.4 }),
      );
      mug.position.set(bx + 0.18, 1.04, bz - 0.12);
      cafe.add(mug);
    }

    this.buildWoodenChair(cafe, 10.1, 0.1, -2.0, -Math.PI / 2);
    this.buildWoodenChair(cafe, 7.1, 0.1, -2.0, Math.PI / 2);
    this.buildWoodenChair(cafe, 10.1, 0.1, 4.0, -Math.PI / 2);

    this.group.add(cafe);
  }

  private buildMoonlightBeach(textures: ProceduralTextureSet): void {
    // Sandy beach shoreline
    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 28),
      new THREE.MeshStandardMaterial({
        map: textures.beachSand,
        roughness: 0.9,
        metalness: 0.02,
      }),
    );
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(0, 0.01, 28);
    sand.receiveShadow = true;
    this.group.add(sand);

    // Animated Moonlit Ocean
    const oceanGeo = new THREE.PlaneGeometry(240, 110, 48, 22);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    this.oceanBaseY = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      this.oceanBaseY[i] = posAttr.getY(i);
    }
    const oceanMat = new THREE.MeshStandardMaterial({
      color: '#1b476e',
      emissive: '#0c203a',
      roughness: 0.22,
      metalness: 0.58,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.position.set(0, -0.35, 86);
    this.group.add(this.oceanMesh);

    // Wooden lantern pier extending over waves
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.28, 14),
      new THREE.MeshStandardMaterial({ map: textures.warmWood, roughness: 0.72 }),
    );
    pier.position.set(0, 0.34, 35.5);
    pier.castShadow = true;
    pier.receiveShadow = true;
    this.group.add(pier);

    for (const px of [-2.1, 2.1]) {
      for (const pz of [30, 35.5, 41]) {
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.14, 1.9, 8),
          new THREE.MeshStandardMaterial({ color: '#5c3c27', roughness: 0.85 }),
        );
        post.position.set(px, 0.55, pz);
        this.group.add(post);

        const capLight = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 8, 8),
          new THREE.MeshStandardMaterial({
            color: '#fff2c2',
            emissive: '#ffbb55',
            emissiveIntensity: 2.0,
          }),
        );
        capLight.position.set(px, 1.58, pz);
        this.group.add(capLight);
      }
    }

    // Beach loungers
    for (const lx of [-7.5, -4.5]) {
      const lounger = new THREE.Group();
      lounger.position.set(lx, 0, 27.5);
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.16, 2.15),
        new THREE.MeshStandardMaterial({ color: '#8f5d3b', roughness: 0.7 }),
      );
      frame.position.y = 0.28;
      lounger.add(frame);

      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(1.02, 0.1, 1.95),
        new THREE.MeshStandardMaterial({ color: '#e8c5a0', roughness: 0.85 }),
      );
      pad.position.y = 0.39;
      lounger.add(pad);

      const backRest = new THREE.Mesh(
        new THREE.BoxGeometry(1.02, 0.65, 0.12),
        new THREE.MeshStandardMaterial({ color: '#e8c5a0', roughness: 0.85 }),
      );
      backRest.position.set(0, 0.64, -0.78);
      backRest.rotation.x = -0.4;
      lounger.add(backRest);
      this.group.add(lounger);
    }

    // Cozy Seaside Campfire + Sitting Log
    const fireGroup = new THREE.Group();
    fireGroup.position.set(7.2, 0, 26.0);
    const stoneMat = new THREE.MeshStandardMaterial({ color: '#6b6770', roughness: 0.9 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneMat);
      rock.position.set(Math.cos(a) * 0.85, 0.15, Math.sin(a) * 0.85);
      fireGroup.add(rock);
    }
    this.campfireFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.95, 8),
      new THREE.MeshStandardMaterial({
        color: '#ff9436',
        emissive: '#ff5d14',
        emissiveIntensity: 2.5,
      }),
    );
    this.campfireFlame.position.y = 0.45;
    fireGroup.add(this.campfireFlame);

    this.campfireLight = new THREE.PointLight('#ff8c3a', 8.0, 18, 1.7);
    this.campfireLight.position.set(0, 1.2, 0);
    fireGroup.add(this.campfireLight);
    this.group.add(fireGroup);

    // Sitting log near campfire
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.28, 2.8, 10),
      new THREE.MeshStandardMaterial({ color: '#5c3c27', roughness: 0.88 }),
    );
    log.rotation.z = Math.PI / 2;
    log.position.set(7.2, 0.24, 23.6);
    log.castShadow = true;
    this.group.add(log);
  }

  private buildLoveGarden(textures: ProceduralTextureSet): void {
    const garden = new THREE.Group();
    garden.position.set(25, 0, -2);

    // Illuminated Octagonal Gazebo
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(5.2, 5.5, 0.24, 8),
      new THREE.MeshStandardMaterial({ map: textures.courtyardStone, roughness: 0.72 }),
    );
    deck.position.y = 0.1;
    deck.receiveShadow = true;
    garden.add(deck);

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#f5ece0', roughness: 0.55 });
    for (const [px, pz] of [[-4.1, -4.1], [4.1, -4.1], [-4.1, 4.1], [4.1, 4.1]]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 4.0, 12), pillarMat);
      col.position.set(px, 2.1, pz);
      col.castShadow = true;
      garden.add(col);
    }

    const domeRoof = new THREE.Mesh(
      new THREE.ConeGeometry(6.2, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: '#6b4768', roughness: 0.72 }),
    );
    domeRoof.position.y = 5.1;
    domeRoof.castShadow = true;
    garden.add(domeRoof);

    // Toggleable gazebo fairy light bulbs
    const bulbGeo = new THREE.SphereGeometry(0.14, 8, 8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const bulb = new THREE.Mesh(
        bulbGeo,
        new THREE.MeshStandardMaterial({
          color: '#ffe8b8',
          emissive: '#ffaa52',
          emissiveIntensity: 2.2,
        }),
      );
      bulb.position.set(Math.cos(a) * 4.9, 4.05, Math.sin(a) * 4.9);
      garden.add(bulb);
      this.gazeboBulbMeshes.push(bulb);
    }

    const gazeboLight = new THREE.PointLight('#ffb76b', 6.5, 22, 1.5);
    gazeboLight.position.set(0, 3.6, 0);
    garden.add(gazeboLight);
    this.gazeboLightNodes.push(gazeboLight);

    // Garden wooden bench
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.45, 2.4),
      new THREE.MeshStandardMaterial({ color: '#7a4d32', roughness: 0.75 }),
    );
    bench.position.set(-3.2, 0.34, 0);
    bench.castShadow = true;
    garden.add(bench);

    // Instanced colorful flower blossoms surrounding the gazebo
    const flowerCount = 120;
    const flowerGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.04 });
    const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
    const dummy = new THREE.Object3D();
    const flowerPalette = [
      new THREE.Color('#f472b6'),
      new THREE.Color('#fbbf24'),
      new THREE.Color('#c084fc'),
      new THREE.Color('#fb7185'),
      new THREE.Color('#fef08a'),
    ];
    for (let i = 0; i < flowerCount; i++) {
      const a = (i / flowerCount) * Math.PI * 2 + (i % 3) * 0.15;
      const r = 6.3 + (i % 5) * 0.9;
      dummy.position.set(Math.cos(a) * r, 0.22, Math.sin(a) * r);
      dummy.scale.setScalar(0.75 + (i % 4) * 0.18);
      dummy.updateMatrix();
      flowers.setMatrixAt(i, dummy.matrix);
      flowers.setColorAt(i, flowerPalette[i % flowerPalette.length]);
    }
    flowers.computeBoundingSphere();
    garden.add(flowers);

    // Illuminated Photo Arch south of gazebo (at world 25, 0, 7.2)
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, 9.2);
    const archMat = new THREE.MeshStandardMaterial({
      color: '#ff9ec7',
      emissive: '#f45b9b',
      emissiveIntensity: 0.9,
      roughness: 0.35,
    });
    const archRing = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.16, 12, 28, Math.PI), archMat);
    archRing.position.y = 1.6;
    archGroup.add(archRing);
    for (const ax of [-2.3, 2.3]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.7, 10), archMat);
      leg.position.set(ax, 0.85, 0);
      archGroup.add(leg);
    }
    garden.add(archGroup);

    this.group.add(garden);
  }

  private buildFunFair(textures: ProceduralTextureSet): void {
    // Festive stone plaza
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(11.5, 11.8, 0.08, 24),
      new THREE.MeshStandardMaterial({ map: textures.courtyardStone, roughness: 0.8 }),
    );
    plaza.position.set(22, -0.01, -26);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Illuminated Ferris Wheel
    const supportMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.35,
      metalness: 0.65,
    });
    for (const side of [-1, 1]) {
      const leg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 12.2, 10), supportMat);
      leg1.position.set(FERRIS_CENTER.x + side * 3.5, 5.2, FERRIS_CENTER.z - 1.2);
      leg1.rotation.z = side * 0.28;
      leg1.castShadow = true;
      this.group.add(leg1);

      const leg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 12.2, 10), supportMat);
      leg2.position.set(FERRIS_CENTER.x + side * 3.5, 5.2, FERRIS_CENTER.z + 1.2);
      leg2.rotation.z = side * 0.28;
      this.group.add(leg2);
    }

    this.ferrisWheelGroup = new THREE.Group();
    this.ferrisWheelGroup.position.set(FERRIS_CENTER.x, FERRIS_CENTER.y, FERRIS_CENTER.z);

    const rimMat = new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#f59e0b',
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.7,
    });

    for (const zOff of [-0.95, 0.95]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(FERRIS_RADIUS, 0.16, 10, 36), rimMat);
      rim.position.z = zOff;
      this.ferrisWheelGroup.add(rim);
    }

    const spokeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.75 });
    const cabinColors = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#a78bfa', '#fb7185', '#38bdf8', '#facc15'];

    for (let i = 0; i < FERRIS_CABIN_COUNT; i++) {
      const a = (i / FERRIS_CABIN_COUNT) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, FERRIS_RADIUS * 2, 6), spokeMat);
      spoke.rotation.z = a;
      this.ferrisWheelGroup.add(spoke);

      // Gondola cabin
      const cabin = new THREE.Group();
      cabin.position.set(Math.cos(a) * FERRIS_RADIUS, Math.sin(a) * FERRIS_RADIUS, 0);

      const bucket = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.9, 1.55),
        new THREE.MeshStandardMaterial({
          color: cabinColors[i % cabinColors.length],
          roughness: 0.45,
          metalness: 0.15,
        }),
      );
      bucket.position.y = -0.9;
      bucket.castShadow = true;
      cabin.add(bucket);

      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(1.05, 0.55, 4),
        new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.5 }),
      );
      canopy.rotation.y = Math.PI / 4;
      canopy.position.y = 0.05;
      cabin.add(canopy);

      this.ferrisWheelGroup.add(cabin);
      this.ferrisCabins.push(cabin);
    }

    this.group.add(this.ferrisWheelGroup);

    // Fun Fair ticket & snack booth
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 3.0, 2.8),
      new THREE.MeshStandardMaterial({ color: '#a84764', roughness: 0.75 }),
    );
    booth.position.set(13.8, 1.5, -23.0);
    booth.castShadow = true;
    this.group.add(booth);

    const boothRoof = new THREE.Mesh(
      new THREE.BoxGeometry(4.7, 0.4, 3.4),
      new THREE.MeshStandardMaterial({ map: textures.cafeAwning, roughness: 0.7 }),
    );
    boothRoof.position.set(13.8, 3.2, -23.0);
    this.group.add(boothRoof);

    const boothSnow = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.12, 3.5),
      new THREE.MeshStandardMaterial({ color: '#eef5ff', roughness: 0.88 }),
    );
    boothSnow.position.set(13.8, 3.45, -23.0);
    this.group.add(boothSnow);

    // Fun Fair Firework Launcher Stand
    this.buildFireworkStand(14.0, 0, -19.5);

    const fairLight = new THREE.PointLight('#ffcf75', 8.5, 28, 1.5);
    fairLight.position.set(22, 9, -22);
    this.group.add(fairLight);
  }

  private buildFireworkStand(x: number, y: number, z: number): void {
    const stand = new THREE.Group();
    stand.position.set(x, y, z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.85, 10),
      new THREE.MeshStandardMaterial({ color: '#452b4f', roughness: 0.65 }),
    );
    base.position.y = 0.42;
    base.castShadow = true;
    stand.add(base);

    const rocketBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.65, 10),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.4 }),
    );
    rocketBody.position.y = 1.1;
    stand.add(rocketBody);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.34, 10),
      new THREE.MeshStandardMaterial({
        color: '#fde047',
        emissive: '#f59e0b',
        emissiveIntensity: 0.9,
      }),
    );
    cone.position.y = 1.58;
    stand.add(cone);

    this.group.add(stand);
  }

  private buildWoodenChair(
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rotY: number,
  ): void {
    const chair = new THREE.Group();
    chair.position.set(x, y, z);
    chair.rotation.y = rotY;
    const mat = new THREE.MeshStandardMaterial({ color: '#78482e', roughness: 0.7 });

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.68), mat);
    seat.position.y = 0.45;
    seat.castShadow = true;
    chair.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.08), mat);
    back.position.set(0, 0.78, -0.3);
    chair.add(back);

    for (const [lx, lz] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 6), mat);
      leg.position.set(lx, 0.22, lz);
      chair.add(leg);
    }

    parent.add(chair);
  }

  private buildCuteDogProp(x: number, y: number, z: number): void {
    const dog = new THREE.Group();
    dog.position.set(x, y, z);
    dog.rotation.y = -0.35;
    const fur = new THREE.MeshStandardMaterial({ color: '#d99552', roughness: 0.78 });
    const belly = new THREE.MeshStandardMaterial({ color: '#fff3df', roughness: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: '#1f1820', roughness: 0.4 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 8, 12), fur);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.34, 0);
    body.castShadow = true;
    dog.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), fur);
    head.position.set(0, 0.56, 0.22);
    head.castShadow = true;
    dog.add(head);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), belly);
    snout.position.set(0, 0.5, 0.38);
    dog.add(snout);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), dark);
    nose.position.set(0, 0.53, 0.46);
    dog.add(nose);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 6), fur);
      ear.position.set(side * 0.14, 0.76, 0.18);
      ear.rotation.z = -side * 0.25;
      dog.add(ear);
    }

    // Festive Santa Hat on the courtyard puppy!
    const santaRed = new THREE.MeshStandardMaterial({ color: '#d62839', roughness: 0.72 });
    const santaWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 });
    const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.04, 7, 14), santaWhite);
    hatRim.rotation.x = Math.PI / 2;
    hatRim.position.set(0, 0.75, 0.22);
    dog.add(hatRim);

    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 10), santaRed);
    hatCone.position.set(-0.02, 0.88, 0.19);
    hatCone.rotation.z = 0.24;
    hatCone.rotation.x = -0.18;
    dog.add(hatCone);

    const hatPom = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), santaWhite);
    hatPom.position.set(-0.06, 1.01, 0.15);
    dog.add(hatPom);

    this.group.add(dog);
  }

  private buildTreesAndLampPosts(isSoftwareGl: boolean): void {
    // Stylized multi-part polygonal trees via InstancedMesh (1:1 synced with WorldData colliders)
    const treePositions = TREE_POSITIONS;

    const trunkGeo = new THREE.CylinderGeometry(0.26, 0.38, 2.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3c28', roughness: 0.9 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    trunks.castShadow = !isSoftwareGl;

    const crown1Geo = new THREE.DodecahedronGeometry(1.65, 1);
    const crown2Geo = new THREE.DodecahedronGeometry(1.2, 1);
    const snowCrownGeo = new THREE.DodecahedronGeometry(1.18, 1);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#245d4a', roughness: 0.84 });
    const treeSnowMat = new THREE.MeshStandardMaterial({ color: '#ebf3ff', roughness: 0.88 });
    const crowns1 = new THREE.InstancedMesh(crown1Geo, crownMat, treePositions.length);
    const crowns2 = new THREE.InstancedMesh(crown2Geo, crownMat, treePositions.length);
    const snowCaps = new THREE.InstancedMesh(snowCrownGeo, treeSnowMat, treePositions.length);
    crowns1.castShadow = !isSoftwareGl;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    treePositions.forEach(([tx, tz], i) => {
      const s = 0.88 + (i % 4) * 0.12;
      dummy.position.set(tx, 1.1 * s, tz);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 2.85 * s, tz);
      dummy.updateMatrix();
      crowns1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx + 0.45 * s, 3.7 * s, tz - 0.35 * s);
      dummy.updateMatrix();
      crowns2.setMatrixAt(i, dummy.matrix);

      // Gentle frosted snow cap resting atop each perimeter tree
      dummy.position.set(tx + 0.28 * s, 4.25 * s, tz - 0.22 * s);
      dummy.scale.set(s * 0.92, s * 0.42, s * 0.92);
      dummy.updateMatrix();
      snowCaps.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.43 + (i % 3) * 0.02, 0.44, 0.27 + (i % 4) * 0.03);
      crowns1.setColorAt(i, tint);
      crowns2.setColorAt(i, tint.clone().offsetHSL(0, 0, 0.05));
    });

    trunks.computeBoundingSphere();
    crowns1.computeBoundingSphere();
    crowns2.computeBoundingSphere();
    snowCaps.computeBoundingSphere();
    this.group.add(trunks, crowns1, crowns2, snowCaps);

    // Warm streetlamp posts along pathways (1:1 synced with WorldData colliders)
    const postMat = new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.4, metalness: 0.7 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: '#fff4cf',
      emissive: '#ffb84d',
      emissiveIntensity: 2.4,
    });

    for (const [lx, lz] of LAMP_POSITIONS) {
      const lamp = new THREE.Group();
      lamp.position.set(lx, 0, lz);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.8, 8), postMat);
      pole.position.y = 1.9;
      pole.castShadow = true;
      lamp.add(pole);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lanternMat);
      bulb.position.y = 3.95;
      lamp.add(bulb);
      this.group.add(lamp);
    }
  }

  private buildRocks(isSoftwareGl: boolean): void {
    // 1. Stylized large solid boulders matching ROCK_POSITIONS colliders 1:1
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#737083',
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });
    const instancedRocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_POSITIONS.length);
    instancedRocks.castShadow = !isSoftwareGl;
    instancedRocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    ROCK_POSITIONS.forEach((rock, i) => {
      dummy.position.set(rock.x, rock.height * 0.42, rock.z);
      dummy.rotation.set((i % 3) * 0.14, rock.rotY, ((i + 1) % 3) * 0.12);
      dummy.scale.set(rock.radius, rock.height * 0.68, rock.radius * 0.92);
      dummy.updateMatrix();
      instancedRocks.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.68 - (i % 4) * 0.04, 0.08, 0.42 + (i % 3) * 0.05);
      instancedRocks.setColorAt(i, tint);
    });

    instancedRocks.computeBoundingSphere();
    this.group.add(instancedRocks);

    // 2. Low jumpable small stones matching SMALL_STONE_POSITIONS colliders 1:1
    const smallStoneGeo = new THREE.CylinderGeometry(0.86, 1.0, 1.0, 7);
    const smallStoneMat = new THREE.MeshStandardMaterial({
      color: '#9591a3',
      roughness: 0.85,
      metalness: 0.05,
      flatShading: true,
    });
    const instancedStones = new THREE.InstancedMesh(
      smallStoneGeo,
      smallStoneMat,
      SMALL_STONE_POSITIONS.length,
    );
    instancedStones.castShadow = !isSoftwareGl;
    instancedStones.receiveShadow = true;

    SMALL_STONE_POSITIONS.forEach((stone, i) => {
      dummy.position.set(stone.x, stone.height * 0.5, stone.z);
      dummy.rotation.set(0, stone.rotY, 0);
      dummy.scale.set(stone.radius, stone.height, stone.radius * 0.94);
      dummy.updateMatrix();
      instancedStones.setMatrixAt(i, dummy.matrix);

      tint.setHSL(0.11 + (i % 3) * 0.03, 0.12, 0.56 + (i % 3) * 0.04);
      instancedStones.setColorAt(i, tint);
    });

    instancedStones.computeBoundingSphere();
    this.group.add(instancedStones);
  }

  private buildAmbientParticles(isSoftwareGl: boolean): void {
    const count = 90;
    const positions = new Float32Array(count * 3);
    this.fireflyBase = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const fx = ((i * 53) % 90) - 45;
      const fy = 0.8 + ((i * 19) % 45) / 10;
      const fz = ((i * 71) % 80) - 36;
      positions[i * 3] = fx;
      positions[i * 3 + 1] = fy;
      positions[i * 3 + 2] = fz;
      this.fireflyBase[i * 3] = fx;
      this.fireflyBase[i * 3 + 1] = fy;
      this.fireflyBase[i * 3 + 2] = fz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#ffe28a',
      size: 0.2,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireflyPoints = new THREE.Points(geo, mat);
    this.fireflyPoints.visible = !isSoftwareGl;
    this.group.add(this.fireflyPoints);
  }
}
