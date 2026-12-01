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

  private currentPos = new THREE.Vector3(0.4, 2.2, 2.2);
  private currentLook = new THREE.Vector3(-0.75, 1.05, -2.5);
  private cinematic: CinematicTarget | null = null;

  rotate(deltaX: number, deltaY: number): void {
    const scale = 0.0055 * this.sensitivity;
    this.yaw -= deltaX * scale;
    this.pitch = THREE.MathUtils.clamp(this.pitch + deltaY * scale, 0.08, 1.18);
  }

  zoom(delta: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance + delta * 0.006, 3.6, 14.5);
  }

  resetView(behindRotY: number): void {
    this.yaw = behindRotY + Math.PI;
    this.pitch = 0.34;
    this.distance = 7.4;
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
   * (positioned cleanly in the right viewport space on desktop, and centered upper frame on mobile).
   */
  updateMenuPreviewCamera(
    camera: THREE.PerspectiveCamera,
    previewPos: THREE.Vector3,
    elapsed: number,
    delta: number,
    isMobile: boolean,
  ): void {
    const dt = Math.min(0.05, delta);
    const swayX = Math.sin(elapsed * 0.45) * 0.16;
    const swayY = Math.sin(elapsed * 0.7) * 0.05;

    if (isMobile) {
      // Frame character in the upper half of portrait viewport above the bottom menu panel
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

    const posAlpha = 1 - Math.exp(-9.0 * dt);
    const lookAlpha = 1 - Math.exp(-12.0 * dt);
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
