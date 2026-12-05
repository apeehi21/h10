import * as THREE from 'three';
import { WORLD_COLLIDERS, WORLD_CYLINDER_COLLIDERS } from './WorldData.ts';

export interface CinematicTarget {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  until: number; // 0 = indefinite until cleared
}

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

export class CameraController {
  yaw = 0;
  pitch = 0.34;
  distance = 7.4;
  sensitivity = 1.0;

  private targetYaw = 0;
  private targetPitch = 0.34;
  private targetDistance = 7.4;

  private currentPos = new THREE.Vector3(0.4, 2.2, 2.2);
  private currentLook = new THREE.Vector3(-0.75, 1.05, -2.5);
  private cinematic: CinematicTarget | null = null;

  rotate(deltaX: number, deltaY: number, viewportShortSide = 720, isTouch = false): void {
    // Clamp sudden pointer spikes (e.g., tab switch or touch resume) so camera never whips
    const clampedX = THREE.MathUtils.clamp(deltaX, -120, 120);
    const clampedY = THREE.MathUtils.clamp(deltaY, -120, 120);

    // Normalize drag sensitivity relative to viewport size so mobile & desktop feel equally balanced
    const refSize = Math.max(320, Math.min(1200, viewportShortSide));
    const baseRadiansPerPx = (isTouch ? 3.2 : 2.55) / refSize;
    const clampedSens = THREE.MathUtils.clamp(this.sensitivity, 0.4, 2.0);
    const scale = baseRadiansPerPx * clampedSens;

    this.targetYaw -= clampedX * scale;
    this.targetPitch = THREE.MathUtils.clamp(
      this.targetPitch + clampedY * scale * 0.85,
      0.1,
      1.15,
    );
  }

  zoom(delta: number): void {
    const clamped = THREE.MathUtils.clamp(delta, -180, 180);
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance + clamped * 0.0055,
      3.8,
      14.0,
    );
  }

  zoomByPinch(deltaPinchPx: number): void {
    const clamped = THREE.MathUtils.clamp(deltaPinchPx, -80, 80);
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance - clamped * 0.025,
      3.8,
      14.0,
    );
  }

  resetView(behindRotY: number): void {
    this.yaw = behindRotY + Math.PI;
    this.targetYaw = this.yaw;
    this.pitch = 0.34;
    this.targetPitch = 0.34;
    this.distance = 7.4;
    this.targetDistance = 7.4;
    this.cinematic = null;
  }

  setCinematic(position: THREE.Vector3, lookAt: THREE.Vector3, durationMs = 0): void {
    this.cinematic = {
      position: position.clone(),
      lookAt: lookAt.clone(),
      until: durationMs > 0 ? performance.now() + durationMs : 0,
    };
  }

  clearCinematic(): void {
    this.cinematic = null;
  }

  /**
   * Frames the live 3D preview character beside the minimal starting screen controls
   * (positioned cleanly in the right viewport space on desktop and mobile landscape,
   * and centered upper frame on narrow portrait screens).
   */
  updateMenuPreviewCamera(
    camera: THREE.PerspectiveCamera,
    previewPos: THREE.Vector3,
    elapsed: number,
    delta: number,
    isPortrait: boolean,
  ): void {
    const dt = Math.min(0.05, delta);
    const swayX = Math.sin(elapsed * 0.45) * 0.16;
    const swayY = Math.sin(elapsed * 0.7) * 0.05;

    if (isPortrait) {
      _desiredPos.set(previewPos.x + swayX, previewPos.y + 1.48 + swayY, previewPos.z + 3.85);
      _desiredLook.set(previewPos.x, previewPos.y + 0.58, previewPos.z);
    } else {
      // Shift lookAt left of character so the character appears prominently on the right beside the buttons
      _desiredPos.set(previewPos.x - 0.78 + swayX, previewPos.y + 1.42 + swayY, previewPos.z + 3.55);
      _desiredLook.set(previewPos.x - 0.88, previewPos.y + 0.96, previewPos.z);
    }

    const alpha = 1 - Math.exp(-5.0 * dt);
    this.currentPos.lerp(_desiredPos, alpha);
    this.currentLook.lerp(_desiredLook, alpha);
    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
  }

  updateGameplay(
    camera: THREE.PerspectiveCamera,
    targetPos: THREE.Vector3,
    delta: number,
  ): void {
    const dt = Math.min(0.05, delta);

    // Smooth frame-rate independent angular & zoom damping
    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 18, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 18, dt);
    this.distance = THREE.MathUtils.damp(this.distance, this.targetDistance, 14, dt);

    if (this.cinematic && this.cinematic.until > 0 && performance.now() > this.cinematic.until) {
      this.cinematic = null;
    }

    if (this.cinematic) {
      _desiredPos.copy(this.cinematic.position);
      _desiredLook.copy(this.cinematic.lookAt);
    } else {
      _desiredLook.set(targetPos.x, targetPos.y + 1.35, targetPos.z);
      const horizDist = Math.cos(this.pitch) * this.distance;
      const vertDist = Math.sin(this.pitch) * this.distance;

      _desiredPos.set(
        _desiredLook.x + Math.sin(this.yaw) * horizDist,
        Math.max(0.65, _desiredLook.y + vertDist),
        _desiredLook.z + Math.cos(this.yaw) * horizDist,
      );

      // Collision-aware camera pull-in so walls and tall trees do not clip the view
      this.resolveCameraCollision(_desiredLook, _desiredPos);
    }

    const posAlpha = 1 - Math.exp(-12.5 * dt);
    const lookAlpha = 1 - Math.exp(-15.0 * dt);
    this.currentPos.lerp(_desiredPos, posAlpha);
    this.currentLook.lerp(_desiredLook, lookAlpha);

    camera.position.copy(this.currentPos);
    camera.lookAt(this.currentLook);
  }

  private resolveCameraCollision(focus: THREE.Vector3, desired: THREE.Vector3): void {
    _rayDir.subVectors(desired, focus);
    const fullDist = _rayDir.length();
    if (fullDist < 1.5) return;

    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = focus.x + _rayDir.x * t;
      const sy = focus.y + _rayDir.y * t;
      const sz = focus.z + _rayDir.z * t;

      for (const box of WORLD_COLLIDERS) {
        if (box.maxY < 2.5) continue;
        if (
          sy < box.maxY &&
          sx > box.minX - 0.35 &&
          sx < box.maxX + 0.35 &&
          sz > box.minZ - 0.35 &&
          sz < box.maxZ + 0.35
        ) {
          const safeT = Math.max(0.28, (i - 1) / steps);
          desired.set(
            focus.x + _rayDir.x * safeT,
            Math.max(0.85, focus.y + _rayDir.y * safeT),
            focus.z + _rayDir.z * safeT,
          );
          return;
        }
      }

      for (const cyl of WORLD_CYLINDER_COLLIDERS) {
        if (cyl.maxY < 2.8) continue;
        const dx = sx - cyl.x;
        const dz = sz - cyl.z;
        const hitR = cyl.radius + 0.3;
        if (sy < cyl.maxY && dx * dx + dz * dz < hitR * hitR) {
          const safeT = Math.max(0.32, (i - 1) / steps);
          desired.set(
            focus.x + _rayDir.x * safeT,
            Math.max(0.85, focus.y + _rayDir.y * safeT),
            focus.z + _rayDir.z * safeT,
          );
          return;
        }
      }
    }
  }
}
