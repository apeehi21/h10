import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DEFAULT_INTERACT_RADIUS,
  SERVER_TICK_MS,
  type AnimationState,
  type CharacterAppearance,
  type FacialExpression,
  type PlayerNetworkState,
  type RoomSnapshot,
  type SeatTransform,
  type SharedObjectState,
  type SharedWorldEvent,
  type UpperEmoteState,
} from '../../shared/protocol.ts';
import {
  LOCATION_LABELS,
  type GameSettings,
  type GraphicsQuality,
  type HudSnapshot,
  type LocationId,
  type NearbyPlayerInfo,
} from '../types/game.ts';
import { AudioManager } from './AudioManager.ts';
import { CameraController } from './CameraController.ts';
import { CharacterRig } from './CharacterRig.ts';
import { InteractionManager } from './InteractionManager.ts';
import { PlayerController, type MovementInputState } from './PlayerController.ts';
import { detectSoftwareWebGL, scheduleAfterDraw } from './softwareGl.ts';
import { createWorldTextures, type ProceduralTextureSet } from './textures.ts';
import { WorldBuilder } from './WorldBuilder.ts';
import {
  detectLocation,
  getFerrisCabinWorldPosition,
  getGroundHeightAt,
  hasClearLineOfSight,
} from './WorldData.ts';

interface RemoteAvatar {
  rig: CharacterRig;
  targetPos: THREE.Vector3;
  targetRotY: number;
  state: PlayerNetworkState;
}

export interface WorldEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onEmitMove: (
    x: number,
    y: number,
    z: number,
    rotY: number,
    anim: AnimationState,
    upperEmote: UpperEmoteState,
  ) => void;
  onRequestInteract: (
    objectId: string,
    action:
      | 'sit'
      | 'stand'
      | 'sleep'
      | 'wake'
      | 'ride'
      | 'leave_ride'
      | 'order_coffee'
      | 'fireworks'
      | 'toggle_lights'
      | 'photo_pose',
    seatPos?: SeatTransform,
    standPos?: SeatTransform,
  ) => void;
  onRequestEmote: (emote: 'wave' | 'highfive' | 'dance', expression?: FacialExpression) => void;
}

const _camPos = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const MENU_PREVIEW_POS = new THREE.Vector3(0, 0, -2.5);

export class WorldEngine {
  readonly audio: AudioManager;

  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private world: WorldBuilder;
  private playerCtrl = new PlayerController();
  private camCtrl = new CameraController();
  private interactions = new InteractionManager();
  private callbacks: WorldEngineCallbacks;

  private isSoftwareGl: boolean;
  private graphicsQuality: GraphicsQuality = 'high';
  private mode: 'menu' | 'world' = 'menu';
  private localPlayerId: string | null = null;
  private localPublicId: string | null = null;
  private localIsHost = false;
  private localRig: CharacterRig | null = null;
  private menuPreviewRig: CharacterRig | null = null;
  private menuPreviewWaveUntil = 0;
  private remoteAvatars = new Map<string, RemoteAvatar>();
  private sharedObjects: Record<string, SharedObjectState> = {};

  private sittingAt: string | null = null;
  private optimisticSeatGraceUntil = 0;
  private activeRide: string | null = null;
  private holdingItem: string | null = null;
  private isPhotoMode = false;
  private currentLocation: LocationId = 'courtyard';

  private keys = new Set<string>();
  private joystickVec = { x: 0, y: 0 };
  private jumpQueued = false;

  // Configurable proximity interaction radius & subtle ground ring indicator
  private interactionRadius = DEFAULT_INTERACT_RADIUS;
  private showInteractionRing = true;
  private interactionRingMesh: THREE.Mesh;
  private interactionRingMat: THREE.MeshBasicMaterial;
  private hasPlayerInRange = false;

  // Multi-touch safe pointer tracking for 1-finger camera drag & 2-finger pinch zoom
  private activeCameraPointers = new Map<number, { x: number; y: number; isTouch: boolean }>();
  private activeCameraPointerId: number | null = null;
  private lastPinchDistance: number | null = null;

  private clock = new THREE.Clock();
  private running = false;
  private rafId = 0;
  private swTimerId = 0;
  private lastNetEmitAt = 0;
  private lastHudPushAt = 0;
  private resizeObserver: ResizeObserver;
  private resizeTimers: number[] = [];
  private contextLost = false;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialProfile: { name: string; appearance: CharacterAppearance },
    callbacks: WorldEngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.audio = new AudioManager(initialSettings);
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.15, 280);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.graphicsQuality = initialSettings.graphicsQuality;
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && initialSettings.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);

    // Mandatory studio environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createWorldTextures(maxAniso);
    this.world = new WorldBuilder(this.scene, this.textures, this.isSoftwareGl);

    // Showcase the selected Male/Female character right beside the starting screen buttons
    this.menuPreviewRig = new CharacterRig(
      initialProfile.name,
      initialProfile.appearance,
      this.textures.contactShadow,
      false,
    );
    this.menuPreviewRig.group.position.copy(MENU_PREVIEW_POS);
    this.menuPreviewRig.group.rotation.y = -0.26;
    this.scene.add(this.menuPreviewRig.group);

    // Subtle ground ring showing the local player's proximity interaction radius
    const ringGeo = new THREE.RingGeometry(0.965, 1.0, 56);
    ringGeo.rotateX(-Math.PI / 2);
    this.interactionRingMat = new THREE.MeshBasicMaterial({
      color: '#fcd34d',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.interactionRingMesh = new THREE.Mesh(ringGeo, this.interactionRingMat);
    this.interactionRingMesh.visible = false;
    this.interactionRingMesh.renderOrder = 2;
    this.scene.add(this.interactionRingMesh);

    this.applySettings(initialSettings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event listeners (multi-touch isolated pointer tracking + orientation/viewport resize)
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onViewportResize);
    window.addEventListener('orientationchange', this.onOrientationChange);
    window.visualViewport?.addEventListener('resize', this.onViewportResize);
    window.screen?.orientation?.addEventListener?.('change', this.onOrientationChange);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.running = true;
    this.clock.start();
    this.tick();
  }

  applySettings(settings: GameSettings): void {
    this.audio.updateSettings(settings);
    this.camCtrl.sensitivity = settings.cameraSensitivity;
    this.graphicsQuality = settings.graphicsQuality;

    const targetFar =
      settings.graphicsQuality === 'low'
        ? 180
        : settings.graphicsQuality === 'medium'
          ? 230
          : 280;
    if (this.camera.far !== targetFar) {
      this.camera.far = targetFar;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.world.setGraphicsQuality(settings.graphicsQuality, this.isSoftwareGl);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && settings.graphicsQuality !== 'low';
    this.renderer.shadowMap.needsUpdate = true;

    this.interactionRadius = settings.interactionRadius;
    this.showInteractionRing = settings.showInteractionRing;
    this.interactionRingMesh.scale.setScalar(this.interactionRadius);
  }

  private getTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const dpr = window.devicePixelRatio || 1;
    if (this.graphicsQuality === 'low') return Math.min(dpr, 1.0);
    if (this.graphicsQuality === 'medium') return Math.min(dpr, 1.5);
    return Math.min(dpr, 2.0);
  }

  updateMenuPreview(
    name: string,
    appearance: CharacterAppearance,
    playGreetingWave = false,
  ): void {
    if (this.menuPreviewRig) {
      this.menuPreviewRig.applyAppearance(appearance, appearance.expression);
      this.menuPreviewRig.setNameTag(name, false);
      if (playGreetingWave) {
        this.menuPreviewWaveUntil = performance.now() + 1300;
        this.menuPreviewRig.setUpperEmote('wave');
      }
    }
    if (this.localRig) {
      this.localRig.applyAppearance(appearance, appearance.expression);
      this.localRig.setNameTag(name, this.localIsHost);
    }
  }

  enterWorld(localPlayerId: string, snapshot: RoomSnapshot): void {
    this.mode = 'world';
    this.localPlayerId = localPlayerId;
    const meInitial = snapshot.players.find((p) => p.id === localPlayerId);
    this.localPublicId = meInitial?.publicId ?? null;
    this.localIsHost = Boolean(meInitial?.isHost);
    this.sittingAt = null;
    this.optimisticSeatGraceUntil = 0;
    this.activeRide = null;
    this.holdingItem = null;
    this.isPhotoMode = false;
    this.activeCameraPointers.clear();
    this.activeCameraPointerId = null;
    this.lastPinchDistance = null;

    if (this.menuPreviewRig) {
      this.menuPreviewRig.group.visible = false;
      this.menuPreviewRig.setUpperEmote('none');
    }

    this.clearAvatars();
    this.syncRoomSnapshot(snapshot, true);

    const me = snapshot.players.find((p) => p.id === localPlayerId);
    if (me) {
      this.playerCtrl.reset(me.x, me.y, me.z, me.rotY);
      this.camCtrl.resetView(me.rotY);
    }
    this.pushHudSnapshot(true);
  }

  exitToMenu(profile: { name: string; appearance: CharacterAppearance }): void {
    this.mode = 'menu';
    this.localPlayerId = null;
    this.localPublicId = null;
    this.localIsHost = false;
    this.sittingAt = null;
    this.optimisticSeatGraceUntil = 0;
    this.activeRide = null;
    this.holdingItem = null;
    this.isPhotoMode = false;
    this.activeCameraPointers.clear();
    this.activeCameraPointerId = null;
    this.lastPinchDistance = null;
    this.hasPlayerInRange = false;
    this.interactionRingMesh.visible = false;
    this.keys.clear();
    this.camCtrl.clearCinematic();
    this.clearAvatars();

    if (this.menuPreviewRig) {
      this.menuPreviewRig.group.visible = true;
      this.menuPreviewRig.applyAppearance(profile.appearance, profile.appearance.expression);
      this.menuPreviewRig.setNameTag(profile.name, false);
    }
  }

  rollbackOptimisticSeat(): void {
    if (!this.sittingAt) return;
    const def = this.interactions.getObject(this.sittingAt);
    this.sittingAt = null;
    this.optimisticSeatGraceUntil = 0;
    this.camCtrl.clearCinematic();
    if (def?.standPos) {
      this.playerCtrl.teleportSafe(def.standPos);
    }
    this.pushHudSnapshot(true);
  }

  syncRoomSnapshot(snapshot: RoomSnapshot, isInitial = false): void {
    if (this.mode !== 'world') return;

    this.sharedObjects = snapshot.objects;
    this.world.setGazeboLights(snapshot.gazeboLightsOn);

    const seenIds = new Set<string>();
    const now = performance.now();
    let rosterConnectivityChanged = false;

    for (const p of snapshot.players) {
      seenIds.add(p.id);

      if (p.id === this.localPlayerId) {
        this.localPublicId = p.publicId;
        this.localIsHost = p.isHost;
        if (!this.localRig) {
          this.localRig = new CharacterRig(
            p.name,
            p.appearance,
            this.textures.contactShadow,
            p.isHost,
          );
          this.localRig.group.position.set(p.x, p.y, p.z);
          this.localRig.group.rotation.y = p.rotY;
          this.scene.add(this.localRig.group);
        } else {
          this.localRig.applyAppearance(p.appearance, p.expression);
          this.localRig.setNameTag(p.name, p.isHost);
        }

        // Server-authoritative seat/ride/item reconciliation (respect brief optimistic grace window)
        const prevSit = this.sittingAt;
        const prevRide = this.activeRide;

        if (now >= this.optimisticSeatGraceUntil || p.sittingAt === this.sittingAt) {
          this.sittingAt = p.sittingAt;
          if (p.sittingAt === this.sittingAt) {
            this.optimisticSeatGraceUntil = 0;
          }
        }

        this.activeRide = p.activeRide;
        this.holdingItem = p.holdingItem;
        this.localRig.setHoldingItem(p.holdingItem);

        if (prevSit !== this.sittingAt) {
          if (this.sittingAt) {
            this.applySeatCinematic(this.sittingAt);
          } else {
            this.camCtrl.clearCinematic();
            const oldDef = prevSit ? this.interactions.getObject(prevSit) : undefined;
            if (oldDef?.standPos) {
              this.playerCtrl.teleportSafe(oldDef.standPos);
            }
          }
          this.pushHudSnapshot(true);
        }

        if (prevRide && !this.activeRide) {
          this.playerCtrl.reset(24.0, 0, -21.5, 0);
          this.camCtrl.clearCinematic();
          this.pushHudSnapshot(true);
        }
        continue;
      }

      // Remote player avatar strictly bound by server player ID with smooth interpolation
      let remote = this.remoteAvatars.get(p.id);
      if (!remote) {
        rosterConnectivityChanged = true;
        const rig = new CharacterRig(
          p.name,
          p.appearance,
          this.textures.contactShadow,
          p.isHost,
        );
        rig.group.position.set(p.x, p.y, p.z);
        rig.group.rotation.y = p.rotY;
        this.scene.add(rig.group);
        remote = {
          rig,
          targetPos: new THREE.Vector3(p.x, p.y, p.z),
          targetRotY: p.rotY,
          state: p,
        };
        this.remoteAvatars.set(p.id, remote);
      } else {
        if (remote.state.connected !== p.connected) {
          rosterConnectivityChanged = true;
        }
        remote.state = p;
        remote.targetPos.set(p.x, p.y, p.z);
        remote.targetRotY = p.rotY;
        if (isInitial) {
          remote.rig.group.position.copy(remote.targetPos);
          remote.rig.group.rotation.y = p.rotY;
        }
        remote.rig.applyAppearance(p.appearance, p.expression);
        remote.rig.setNameTag(p.name, p.isHost);
        remote.rig.setHoldingItem(p.holdingItem);
      }
      remote.rig.setAnimation(p.anim);
      remote.rig.setUpperEmote(p.upperEmote ?? 'none');
      remote.rig.group.visible = p.connected;
    }

    // Remove players who permanently left
    for (const [id, remote] of this.remoteAvatars.entries()) {
      if (!seenIds.has(id)) {
        rosterConnectivityChanged = true;
        this.scene.remove(remote.rig.group);
        remote.rig.dispose();
        this.remoteAvatars.delete(id);
      }
    }

    if (rosterConnectivityChanged && !isInitial) {
      this.pushHudSnapshot(true);
    }
  }

  handleWorldEvent(event: SharedWorldEvent): void {
    if (event.kind === 'fireworks') {
      this.audio.playFirework();
      this.world.spawnFireworkBurst(event.x, event.y, event.z);
      window.setTimeout(() => {
        if (this.running) this.world.spawnFireworkBurst(event.x - 5, event.y + 3, event.z - 2);
      }, 360);
      window.setTimeout(() => {
        if (this.running) this.world.spawnFireworkBurst(event.x + 5, event.y + 2, event.z - 3);
      }, 720);

      if (event.triggeredBy === this.localPlayerId) {
        this.camCtrl.setCinematic(
          new THREE.Vector3(
            this.playerCtrl.position.x,
            this.playerCtrl.position.y + 2.2,
            this.playerCtrl.position.z + 7.2,
          ),
          new THREE.Vector3(event.x, event.y - 2, event.z),
          2800,
        );
      }
    } else if (event.kind === 'highfive_spark') {
      this.audio.playInteract();
      this.world.spawnFireworkBurst(event.x, event.y + 0.6, event.z);
    } else if (event.kind === 'coffee_served' || event.kind === 'gazebo_lights') {
      this.audio.playInteract();
    } else if (event.kind === 'photo_flash') {
      this.audio.playInteract();
      if (event.triggeredBy === this.localPlayerId) {
        this.camCtrl.setCinematic(
          new THREE.Vector3(event.x, event.y + 0.7, event.z + 5.2),
          new THREE.Vector3(event.x, event.y - 0.1, event.z),
          3200,
        );
      }
    }
  }

  showPlayerChatBubble(playerId: string, text: string): void {
    if (playerId === this.localPlayerId && this.localRig) {
      this.localRig.showChatBubble(text);
      return;
    }
    const remote = this.remoteAvatars.get(playerId);
    if (remote) {
      remote.rig.showChatBubble(text);
    }
  }

  // --- Controls API for HUD & Multi-Touch ---
  setJoystick(x: number, y: number): void {
    this.joystickVec.x = x;
    this.joystickVec.y = y;
  }

  rotateCameraBy(dx: number, dy: number, isTouch = false): void {
    this.camCtrl.clearCinematic();
    this.isPhotoMode = false;
    const shortSide = Math.min(
      Math.max(1, this.container.clientWidth),
      Math.max(1, this.container.clientHeight),
    );
    this.camCtrl.rotate(dx, dy, shortSide, isTouch);
  }

  triggerJump(): void {
    this.audio.unlock();
    if (this.sittingAt || this.activeRide) {
      this.triggerPrimaryInteract();
      return;
    }
    this.jumpQueued = true;
  }

  triggerEmote(emote: 'wave' | 'highfive' | 'dance'): void {
    this.audio.unlock();
    if (emote === 'wave') {
      // Hand-wave works seamlessly while standing, walking, running, jumping, OR sitting!
      this.playerCtrl.triggerWave(2400);
      this.audio.playClick();
      this.callbacks.onRequestEmote('wave');
      this.pushHudSnapshot(true);
      return;
    }
    if (this.sittingAt || this.activeRide) return;
    this.playerCtrl.triggerEmote(emote, emote === 'dance' ? 4000 : 2200);
    this.audio.playClick();
    this.callbacks.onRequestEmote(emote);
  }

  triggerPrimaryInteract(): void {
    this.audio.unlock();
    if (!this.localPlayerId) return;

    const nearest = this.interactions.findNearest(
      this.playerCtrl.position.x,
      this.playerCtrl.position.z,
      this.localPlayerId,
      this.sittingAt,
      this.activeRide,
      this.sharedObjects,
    );
    if (!nearest || nearest.occupiedByOther) return;

    this.audio.playInteract();

    if (nearest.action === 'sit' || nearest.action === 'sleep') {
      const def = this.interactions.getObject(nearest.id);
      if (def?.seatPos) {
        const isSleep = nearest.action === 'sleep';
        // Optimistic immediate seating / sleeping aligned cleanly to seatAnchor
        this.sittingAt = nearest.id;
        this.optimisticSeatGraceUntil = performance.now() + 650;
        this.playerCtrl.position.set(def.seatPos.x, def.seatPos.y, def.seatPos.z);
        this.playerCtrl.rotationY = def.seatPos.rotY;
        this.playerCtrl.anim = isSleep ? 'sleep' : 'sit';
        this.applySeatCinematic(nearest.id);
        this.callbacks.onRequestInteract(
          nearest.id,
          isSleep ? 'sleep' : 'sit',
          def.seatPos,
          def.standPos,
        );
        this.pushHudSnapshot(true);
        return;
      }
    }

    if (nearest.action === 'stand' || nearest.action === 'wake') {
      const def = this.interactions.getObject(nearest.id);
      this.sittingAt = null;
      this.optimisticSeatGraceUntil = performance.now() + 650;
      this.camCtrl.clearCinematic();
      if (def?.standPos) {
        this.playerCtrl.teleportSafe(def.standPos);
      }
      this.callbacks.onRequestInteract(
        nearest.id,
        nearest.action,
        undefined,
        def?.standPos,
      );
      this.pushHudSnapshot(true);
      return;
    }

    if (nearest.action === 'leave_ride') {
      const def = this.interactions.getObject(nearest.id);
      this.callbacks.onRequestInteract(nearest.id, 'leave_ride', undefined, def?.standPos);
      return;
    }

    this.callbacks.onRequestInteract(nearest.id, nearest.action);
  }

  togglePhotoMode(): void {
    this.audio.unlock();
    this.isPhotoMode = !this.isPhotoMode;
    if (this.isPhotoMode) {
      const p = this.playerCtrl.position;
      const forwardX = Math.sin(this.playerCtrl.rotationY);
      const forwardZ = Math.cos(this.playerCtrl.rotationY);
      this.camCtrl.setCinematic(
        new THREE.Vector3(p.x + forwardX * 4.4, p.y + 1.85, p.z + forwardZ * 4.4),
        new THREE.Vector3(p.x, p.y + 1.15, p.z),
      );
      this.triggerEmote('wave');
    } else {
      this.camCtrl.clearCinematic();
    }
    this.pushHudSnapshot(true);
  }

  resetCamera(): void {
    this.isPhotoMode = false;
    this.camCtrl.resetView(this.playerCtrl.rotationY);
    this.pushHudSnapshot(true);
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.swTimerId);
    for (const t of this.resizeTimers) window.clearTimeout(t);
    this.resizeTimers = [];

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onViewportResize);
    window.removeEventListener('orientationchange', this.onOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.onViewportResize);
    window.screen?.orientation?.removeEventListener?.('change', this.onOrientationChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('wheel', this.onWheel);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver.disconnect();
    this.clearAvatars();
    if (this.menuPreviewRig) {
      this.menuPreviewRig.dispose();
      this.menuPreviewRig = null;
    }
    this.scene.remove(this.interactionRingMesh);
    this.interactionRingMesh.geometry.dispose();
    this.interactionRingMat.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }

  private applySeatCinematic(seatId: string): void {
    const def = this.interactions.getObject(seatId);
    if (def?.cinematicCamera && def.seatPos) {
      this.camCtrl.setCinematic(
        new THREE.Vector3(
          def.seatPos.x + def.cinematicCamera.offsetX,
          def.seatPos.y + def.cinematicCamera.offsetY,
          def.seatPos.z + def.cinematicCamera.offsetZ,
        ),
        new THREE.Vector3(
          def.seatPos.x,
          def.seatPos.y + def.cinematicCamera.lookOffsetY,
          def.seatPos.z,
        ),
      );
    }
  }

  private tick = (): void => {
    if (!this.running) return;
    const delta = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.getElapsedTime();

    this.world.update(delta, elapsed);

    if (this.mode === 'menu') {
      if (this.menuPreviewRig) {
        if (this.menuPreviewWaveUntil > 0 && performance.now() >= this.menuPreviewWaveUntil) {
          this.menuPreviewWaveUntil = 0;
          this.menuPreviewRig.setUpperEmote('none');
        }
        // Subtle lively idle turn so preview character feels alive beside the buttons
        this.menuPreviewRig.group.rotation.y = -0.24 + Math.sin(elapsed * 0.8) * 0.14;
        this.menuPreviewRig.update(delta);
      }
      const isPortrait = this.container.clientHeight > this.container.clientWidth;
      this.camCtrl.updateMenuPreviewCamera(
        this.camera,
        MENU_PREVIEW_POS,
        elapsed,
        delta,
        isPortrait,
      );
    } else {
      this.updateGameplay(delta);
    }

    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      scheduleAfterDraw(this.renderer, this.tick, (id) => {
        this.swTimerId = id;
      });
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private updateGameplay(delta: number): void {
    // 1. Compute locked seat, bed, or Ferris wheel cabin position if seated/sleeping/riding
    let lockedSeatPos: SeatTransform | null = null;
    let lockedAnim: 'sit' | 'sleep' = 'sit';
    if (this.activeRide) {
      const cabinPos = getFerrisCabinWorldPosition(0, this.world.wheelAngle);
      lockedSeatPos = { x: cabinPos.x, y: cabinPos.y + 0.15, z: cabinPos.z, rotY: 0 };

      _camPos.set(cabinPos.x + 5.5, cabinPos.y + 2.2, cabinPos.z + 8.5);
      _camLook.set(cabinPos.x, cabinPos.y + 0.9, cabinPos.z);
      this.camCtrl.setCinematic(_camPos, _camLook);
    } else if (this.sittingAt) {
      const def = this.interactions.getObject(this.sittingAt);
      if (def?.seatPos) {
        lockedSeatPos = def.seatPos;
        lockedAnim = def.action === 'sleep' ? 'sleep' : 'sit';
      }
    }

    // 2. Gather simultaneous movement + sprint + jump input (keyboard + multi-touch joystick)
    let kbForward = 0;
    let kbRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbRight -= 1;

    const input: MovementInputState = {
      forward: THREE.MathUtils.clamp(kbForward + this.joystickVec.y, -1, 1),
      right: THREE.MathUtils.clamp(kbRight + this.joystickVec.x, -1, 1),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jumpRequested: this.jumpQueued,
    };
    this.jumpQueued = false;

    // 3. Update local capsule character controller & rig (use explicit Stand Up / Wake Up / E / Space)
    this.playerCtrl.update(
      delta,
      input,
      this.camCtrl.yaw,
      lockedSeatPos,
      (running) => this.audio.playFootstep(running),
      () => this.audio.playJump(),
      lockedAnim,
    );

    if (this.localRig) {
      this.localRig.group.position.copy(this.playerCtrl.position);
      this.localRig.group.rotation.y = this.playerCtrl.rotationY;
      this.localRig.setAnimation(this.playerCtrl.anim);
      this.localRig.setUpperEmote(this.playerCtrl.upperEmote);
      this.localRig.update(delta);
    }

    // Update subtle proximity interaction radius ring around local player
    const ringVisible =
      this.mode === 'world' &&
      this.showInteractionRing &&
      !this.isPhotoMode &&
      !this.activeRide;
    this.interactionRingMesh.visible = ringVisible;
    if (ringVisible) {
      const groundY = getGroundHeightAt(this.playerCtrl.position.x, this.playerCtrl.position.z);
      this.interactionRingMesh.position.set(
        this.playerCtrl.position.x,
        groundY + 0.035,
        this.playerCtrl.position.z,
      );
      this.interactionRingMesh.scale.setScalar(this.interactionRadius);
      const targetOpacity = this.hasPlayerInRange ? 0.44 : 0.18;
      this.interactionRingMat.opacity = THREE.MathUtils.damp(
        this.interactionRingMat.opacity,
        targetOpacity,
        8,
        delta,
      );
    }

    // 4. Interpolate remote players smoothly (snap cleanly to seat when sitting)
    const interpAlpha = 1 - Math.exp(-12 * delta);
    for (const remote of this.remoteAvatars.values()) {
      if (remote.state.activeRide) {
        const cabin = getFerrisCabinWorldPosition(0, this.world.wheelAngle);
        remote.targetPos.set(cabin.x, cabin.y + 0.15, cabin.z);
      } else if (remote.state.sittingAt) {
        const seatDef = this.interactions.getObject(remote.state.sittingAt);
        if (seatDef?.seatPos) {
          remote.targetPos.set(seatDef.seatPos.x, seatDef.seatPos.y, seatDef.seatPos.z);
          remote.targetRotY = seatDef.seatPos.rotY;
        }
      }
      remote.rig.group.position.lerp(remote.targetPos, interpAlpha);

      let diff = remote.targetRotY - remote.rig.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      remote.rig.group.rotation.y += diff * interpAlpha;
      remote.rig.update(delta);
    }

    // 5. Update follow camera
    this.camCtrl.updateGameplay(this.camera, this.playerCtrl.position, delta);

    // 6. Emit local movement + upperEmote state to authoritative server at ~20Hz
    const now = performance.now();
    if (now - this.lastNetEmitAt >= SERVER_TICK_MS) {
      this.lastNetEmitAt = now;
      this.callbacks.onEmitMove(
        Number(this.playerCtrl.position.x.toFixed(3)),
        Number(this.playerCtrl.position.y.toFixed(3)),
        Number(this.playerCtrl.position.z.toFixed(3)),
        Number(this.playerCtrl.rotationY.toFixed(3)),
        this.playerCtrl.anim,
        this.playerCtrl.upperEmote,
      );
    }

    // 7. Throttled HUD updates (location, nearest object, and nearby players in interaction radius)
    if (now - this.lastHudPushAt >= 110) {
      this.pushHudSnapshot(false);
    }
  }

  private pushHudSnapshot(force: boolean): void {
    if (!force && this.mode !== 'world') return;
    this.lastHudPushAt = performance.now();

    const px = this.playerCtrl.position.x;
    const py = this.playerCtrl.position.y;
    const pz = this.playerCtrl.position.z;

    const loc = detectLocation(px, pz);
    if (loc !== this.currentLocation) {
      this.currentLocation = loc;
      this.audio.setLocation(loc);
    }

    const nearby = this.localPlayerId
      ? this.interactions.findNearest(
          px,
          pz,
          this.localPlayerId,
          this.sittingAt,
          this.activeRide,
          this.sharedObjects,
        )
      : null;

    // Detect connected remote players within medium interaction radius & clear line of sight
    const nearbyPlayers: NearbyPlayerInfo[] = [];
    const maxDistSq = this.interactionRadius * this.interactionRadius;
    for (const remote of this.remoteAvatars.values()) {
      if (!remote.state.connected) continue;
      const rx = remote.rig.group.position.x;
      const rz = remote.rig.group.position.z;
      const dx = rx - px;
      const dz = rz - pz;
      const distSq = dx * dx + dz * dz;
      if (distSq <= maxDistSq && hasClearLineOfSight(px, pz, rx, rz)) {
        nearbyPlayers.push({
          id: remote.state.id,
          publicId: remote.state.publicId,
          name: remote.state.name,
          characterType: remote.state.characterType,
          distance: Number(Math.sqrt(distSq).toFixed(2)),
          primaryColor: remote.state.appearance.primaryColor,
          interactingWith: remote.state.interactingWith ?? null,
        });
      }
    }
    nearbyPlayers.sort((a, b) => a.distance - b.distance);
    this.hasPlayerInRange = nearbyPlayers.length > 0;

    const activeSeatDef = this.sittingAt ? this.interactions.getObject(this.sittingAt) : undefined;
    const isSleeping = Boolean(this.sittingAt && activeSeatDef?.action === 'sleep');

    this.callbacks.onHudUpdate({
      locationId: loc,
      locationName: LOCATION_LABELS[loc],
      nearbyInteraction: nearby,
      nearbyPlayers,
      isSitting: Boolean(this.sittingAt) && !isSleeping,
      isSleeping,
      activeSeatId: this.sittingAt,
      isRiding: Boolean(this.activeRide),
      isPhotoMode: this.isPhotoMode,
      isWaving: this.playerCtrl.isWaving(),
      holdingItem: this.holdingItem,
      localPos: {
        x: Number(px.toFixed(1)),
        y: Number(py.toFixed(1)),
        z: Number(pz.toFixed(1)),
      },
    });
  }

  private clearAvatars(): void {
    if (this.localRig) {
      this.scene.remove(this.localRig.group);
      this.localRig.dispose();
      this.localRig = null;
    }
    for (const remote of this.remoteAvatars.values()) {
      this.scene.remove(remote.rig.group);
      remote.rig.dispose();
    }
    this.remoteAvatars.clear();
  }

  private isTypingInInput(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode !== 'world' || this.isTypingInInput(e.target)) return;
    this.audio.unlock();
    this.keys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        this.triggerJump();
      }
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.triggerPrimaryInteract();
    } else if (e.code === 'Digit1' && !e.repeat) {
      this.triggerEmote('wave');
    } else if (e.code === 'Digit2' && !e.repeat) {
      this.triggerEmote('dance');
    } else if (e.code === 'Digit3' && !e.repeat) {
      this.triggerEmote('highfive');
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.activeCameraPointers.clear();
    this.activeCameraPointerId = null;
    this.lastPinchDistance = null;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'world') return;
    // Ignore non-primary mouse buttons (e.g., right-click context menu)
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this.audio.unlock();
    const isTouch = e.pointerType === 'touch';

    if (this.activeCameraPointers.size < 2) {
      this.activeCameraPointers.set(e.pointerId, { x: e.clientX, y: e.clientY, isTouch });
    }

    if (this.activeCameraPointers.size === 1) {
      this.activeCameraPointerId = e.pointerId;
      this.lastPinchDistance = null;
    } else if (this.activeCameraPointers.size === 2) {
      const pts = Array.from(this.activeCameraPointers.values());
      this.lastPinchDistance = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mode !== 'world') return;
    const prev = this.activeCameraPointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (this.activeCameraPointers.size >= 2) {
      const pts = Array.from(this.activeCameraPointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (this.lastPinchDistance !== null) {
        this.camCtrl.zoomByPinch(dist - this.lastPinchDistance);
      }
      this.lastPinchDistance = dist;
      return;
    }

    if (e.pointerId === this.activeCameraPointerId) {
      this.rotateCameraBy(dx, dy, prev.isTouch);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.activeCameraPointers.delete(e.pointerId);
    if (this.activeCameraPointers.size < 2) {
      this.lastPinchDistance = null;
    }
    if (e.pointerId === this.activeCameraPointerId) {
      const remaining = this.activeCameraPointers.keys().next();
      this.activeCameraPointerId = remaining.done ? null : remaining.value;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mode !== 'world') return;
    e.preventDefault();
    this.camCtrl.zoom(e.deltaY);
  };

  private onViewportResize = (): void => {
    this.handleResize();
  };

  private onOrientationChange = (): void => {
    this.activeCameraPointers.clear();
    this.activeCameraPointerId = null;
    this.lastPinchDistance = null;
    this.handleResize();
    for (const delay of [120, 320]) {
      const id = window.setTimeout(() => {
        if (this.running) this.handleResize();
      }, delay);
      this.resizeTimers.push(id);
    }
  };

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(w, h);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
  };
}
