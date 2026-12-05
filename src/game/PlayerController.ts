import * as THREE from 'three';
import {
  WORLD_BOUND_LIMIT,
  type AnimationState,
  type SeatTransform,
  type UpperEmoteState,
} from '../../shared/protocol.ts';
import {
  getGroundHeightAt,
  WORLD_COLLIDERS,
  WORLD_CYLINDER_COLLIDERS,
} from './WorldData.ts';

export interface MovementInputState {
  forward: number; // -1 to 1
  right: number; // -1 to 1
  sprint: boolean;
  jumpRequested: boolean;
}

export const PLAYER_CAPSULE_RADIUS = 0.42;
export const PLAYER_CAPSULE_HEIGHT = 1.55;

const WALK_SPEED = 4.6;
const RUN_SPEED = 7.5;
const GROUND_ACCEL = 16.5;
const GROUND_DECEL = 14.5;
const AIR_ACCEL = 10.5;
const AIR_DECEL = 4.5;
const GRAVITY = -22.5;
const JUMP_VELOCITY = 8.0;
const MAX_SUBSTEP_DIST = 0.22;
const JUMP_BUFFER_MS = 140;
const COYOTE_TIME_MS = 95;

export interface CollisionResolutionResult {
  x: number;
  z: number;
  vx: number;
  vz: number;
  collided: boolean;
}

/**
 * Pure capsule-vs-environment horizontal depenetration solver.
 * Resolves circle-vs-AABB (buildings, walls, furniture) and circle-vs-cylinder
 * (trees, rocks, streetlamps, signpost, pier posts, tables, campfire, small props)
 * with smooth tangential sliding and zero stuck states.
 */
export function resolveCapsuleCollisions(
  x: number,
  y: number,
  z: number,
  vx = 0,
  vz = 0,
  ignoredColliderId: string | null = null,
): CollisionResolutionResult {
  let px = THREE.MathUtils.clamp(x, -WORLD_BOUND_LIMIT, WORLD_BOUND_LIMIT);
  let pz = THREE.MathUtils.clamp(z, -WORLD_BOUND_LIMIT, 40.5);
  let rvx = vx;
  let rvz = vz;
  let collided = false;

  const r = PLAYER_CAPSULE_RADIUS;
  const rSq = r * r;
  const playerTop = y + PLAYER_CAPSULE_HEIGHT;

  // Iterative push-out handles corners & clustered obstacles cleanly without getting stuck
  for (let iter = 0; iter < 4; iter++) {
    let pushed = false;

    // 1. Capsule vs Axis-Aligned Box Colliders (walls, buildings, furniture, benches, chairs)
    for (const box of WORLD_COLLIDERS) {
      if (ignoredColliderId && box.id === ignoredColliderId) continue;
      const minY = box.minY ?? -1;
      if (y >= box.maxY - 0.08 || playerTop <= minY) continue;

      const closestX = Math.max(box.minX, Math.min(px, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pz, box.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < rSq) {
        collided = true;
        pushed = true;

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = r - dist;
          px += nx * overlap;
          pz += nz * overlap;

          const vn = rvx * nx + rvz * nz;
          if (vn < 0) {
            rvx -= vn * nx;
            rvz -= vn * nz;
          }
        } else {
          // Capsule center is strictly inside the box — push out along shallowest face
          const penLeft = Math.abs(px - box.minX);
          const penRight = Math.abs(box.maxX - px);
          const penFront = Math.abs(pz - box.minZ);
          const penBack = Math.abs(box.maxZ - pz);
          const minPen = Math.min(penLeft, penRight, penFront, penBack);

          if (minPen === penLeft) {
            px = box.minX - r;
            if (rvx > 0) rvx = 0;
          } else if (minPen === penRight) {
            px = box.maxX + r;
            if (rvx < 0) rvx = 0;
          } else if (minPen === penFront) {
            pz = box.minZ - r;
            if (rvz > 0) rvz = 0;
          } else {
            pz = box.maxZ + r;
            if (rvz < 0) rvz = 0;
          }
        }
      }
    }

    // 2. Capsule vs Cylinder Colliders (trees, rocks, lamps, signpost, tables, small solid props)
    for (const cyl of WORLD_CYLINDER_COLLIDERS) {
      if (ignoredColliderId && cyl.id === ignoredColliderId) continue;
      const minY = cyl.minY ?? -1;
      if (y >= cyl.maxY - 0.08 || playerTop <= minY) continue;

      const dx = px - cyl.x;
      const dz = pz - cyl.z;
      const minDist = r + cyl.radius;
      const distSq = dx * dx + dz * dz;

      if (distSq < minDist * minDist) {
        collided = true;
        pushed = true;

        let nx = 1;
        let nz = 0;
        let dist = 0;
        if (distSq > 1e-8) {
          dist = Math.sqrt(distSq);
          nx = dx / dist;
          nz = dz / dist;
        }
        const overlap = minDist - dist;
        px += nx * overlap;
        pz += nz * overlap;

        const vn = rvx * nx + rvz * nz;
        if (vn < 0) {
          rvx -= vn * nx;
          rvz -= vn * nz;
        }
      }
    }

    // 3. Shoreline & pier side safety boundary (prevents walking off pier into deep ocean)
    if (pz > 31.2 && Math.abs(px) > 2.05) {
      if (pz > 32.0 && Math.abs(px) <= 2.95) {
        // Player is on the pier — keep capsule inside pier railings
        px = Math.sign(px) * 2.05;
        rvx = 0;
      } else {
        pz = 31.2;
        if (rvz > 0) rvz = 0;
      }
      collided = true;
      pushed = true;
    }

    px = THREE.MathUtils.clamp(px, -WORLD_BOUND_LIMIT, WORLD_BOUND_LIMIT);
    pz = THREE.MathUtils.clamp(pz, -WORLD_BOUND_LIMIT, 40.5);

    if (!pushed) break;
  }

  return { x: px, z: pz, vx: rvx, vz: rvz, collided };
}

/**
 * Computes the highest walkable support surface beneath the player's capsule:
 * combines terrain/pier/house elevation with the tops of jumpable low obstacles
 * (small stones, campfire log) so characters can jump cleanly OVER or ONTO them
 * without clipping or getting snapped sideways.
 */
export function getSupportHeightAt(
  x: number,
  z: number,
  currentY: number,
  ignoredColliderId: string | null = null,
): number {
  let supportY = getGroundHeightAt(x, z);
  const footRadius = PLAYER_CAPSULE_RADIUS * 0.78;
  const landingTolerance = 0.16;

  for (const cyl of WORLD_CYLINDER_COLLIDERS) {
    if (cyl.category !== 'jumpable') continue;
    if (ignoredColliderId && cyl.id === ignoredColliderId) continue;
    if (currentY < cyl.maxY - landingTolerance) continue;

    const dx = x - cyl.x;
    const dz = z - cyl.z;
    const maxDist = cyl.radius + footRadius;
    if (dx * dx + dz * dz <= maxDist * maxDist) {
      if (cyl.maxY > supportY) {
        supportY = cyl.maxY;
      }
    }
  }

  for (const box of WORLD_COLLIDERS) {
    if (box.category !== 'jumpable') continue;
    if (ignoredColliderId && box.id === ignoredColliderId) continue;
    if (currentY < box.maxY - landingTolerance) continue;

    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz <= footRadius * footRadius) {
      if (box.maxY > supportY) {
        supportY = box.maxY;
      }
    }
  }

  return supportY;
}

export class PlayerController {
  position = new THREE.Vector3(0, 0, 3.5);
  rotationY = Math.PI;
  anim: AnimationState = 'idle';
  upperEmote: UpperEmoteState = 'none';

  private velocityX = 0;
  private velocityZ = 0;
  private velocityY = 0;
  private grounded = true;
  private lastGroundedAt = 0;
  private jumpBufferedUntil = 0;
  private waveUntil = 0;
  private emoteOverride: { anim: 'highfive' | 'dance'; until: number } | null = null;

  reset(x: number, y: number, z: number, rotY: number): void {
    this.position.set(x, y, z);
    this.rotationY = rotY;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.lastGroundedAt = performance.now();
    this.jumpBufferedUntil = 0;
    this.anim = 'idle';
    this.upperEmote = 'none';
    this.waveUntil = 0;
    this.emoteOverride = null;
  }

  /**
   * Place player at a guaranteed safe standing spot (e.g. when standing up from a seat).
   */
  teleportSafe(target: SeatTransform): void {
    const resolved = resolveCapsuleCollisions(target.x, target.y, target.z);
    const groundY = getSupportHeightAt(resolved.x, resolved.z, target.y);
    this.position.set(resolved.x, Math.max(groundY, target.y), resolved.z);
    this.rotationY = target.rotY;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.lastGroundedAt = performance.now();
    this.anim = 'idle';
  }

  /**
   * Independent upper-body hand-wave emote: works seamlessly while standing,
   * walking, running, jumping, or sitting — never freezes locomotion.
   */
  triggerWave(durationMs = 2400): void {
    this.waveUntil = performance.now() + durationMs;
    this.upperEmote = 'wave';
  }

  triggerEmote(emote: 'wave' | 'highfive' | 'dance', durationMs = 2200): void {
    if (emote === 'wave') {
      this.triggerWave(durationMs);
      return;
    }
    this.emoteOverride = {
      anim: emote,
      until: performance.now() + durationMs,
    };
    this.anim = emote;
  }

  isWaving(): boolean {
    return this.upperEmote === 'wave';
  }

  update(
    delta: number,
    input: MovementInputState,
    cameraYaw: number,
    lockedSeatPos: SeatTransform | null,
    onFootstep: (running: boolean) => void,
    onJump: () => void,
    lockedAnim: 'sit' | 'sleep' = 'sit',
  ): void {
    const dt = Math.min(0.05, delta);
    const now = performance.now();

    // Update independent upper-body hand-wave timer (never cancelled by movement or jumping!)
    if (this.waveUntil > 0 && now >= this.waveUntil) {
      this.waveUntil = 0;
      this.upperEmote = 'none';
    } else if (this.waveUntil > now) {
      this.upperEmote = 'wave';
    }

    // Locked seat / bed / ride state: anchor smoothly & stop normal walking/gravity
    if (lockedSeatPos) {
      this.position.set(lockedSeatPos.x, lockedSeatPos.y, lockedSeatPos.z);
      this.rotationY = lockedSeatPos.rotY;
      this.velocityX = 0;
      this.velocityZ = 0;
      this.velocityY = 0;
      this.grounded = true;
      this.lastGroundedAt = now;
      this.jumpBufferedUntil = 0;
      this.emoteOverride = null;
      this.anim = lockedAnim;
      return;
    }

    // Buffer jump requests so pressing Jump while running or just before landing always feels crisp
    if (input.jumpRequested) {
      this.jumpBufferedUntil = now + JUMP_BUFFER_MS;
    }

    // Compute desired camera-relative world movement direction (supports full 360 / diagonal input)
    const inputLen = Math.hypot(input.forward, input.right);
    const hasInput = inputLen > 0.08;

    let targetVx = 0;
    let targetVz = 0;
    // Joystick outer deflection (> 0.78) transitions smoothly into running without a separate Run button
    const isRunning = input.sprint || inputLen > 0.78;

    if (hasInput) {
      this.emoteOverride = null;
      const normF = input.forward / Math.max(1, inputLen);
      const normR = input.right / Math.max(1, inputLen);
      const speed = (isRunning ? RUN_SPEED : WALK_SPEED) * Math.min(1, inputLen);

      // Camera forward is (-sin(yaw), -cos(yaw)), right is (cos(yaw), -sin(yaw))
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);
      const dirX = -sinY * normF + cosY * normR;
      const dirZ = -cosY * normF - sinY * normR;

      targetVx = dirX * speed;
      targetVz = dirZ * speed;
    }

    // Preserve horizontal momentum smoothly while jumping/running simultaneously
    const accelRate = this.grounded
      ? hasInput
        ? GROUND_ACCEL
        : GROUND_DECEL
      : hasInput
        ? AIR_ACCEL
        : AIR_DECEL;
    const blend = 1 - Math.exp(-accelRate * dt);
    this.velocityX += (targetVx - this.velocityX) * blend;
    this.velocityZ += (targetVz - this.velocityZ) * blend;

    // Trigger jump BEFORE horizontal sweep so jumping right in front of a small stone lifts cleanly
    const canJump = this.grounded || now - this.lastGroundedAt <= COYOTE_TIME_MS;
    if (this.jumpBufferedUntil > now && canJump) {
      this.velocityY = JUMP_VELOCITY;
      this.grounded = false;
      this.lastGroundedAt = 0;
      this.jumpBufferedUntil = 0;
      this.emoteOverride = null;
      onJump();
    }

    // Integrate vertical velocity first so rising jumps clear low stones smoothly
    const prevY = this.position.y;
    this.velocityY += GRAVITY * dt;
    this.position.y += this.velocityY * dt;

    // Sub-stepped capsule horizontal sweep + push-out depenetration (zero tunneling, zero stuck)
    const totalDx = this.velocityX * dt;
    const totalDz = this.velocityZ * dt;
    const stepDist = Math.hypot(totalDx, totalDz);
    const substeps = Math.max(1, Math.ceil(stepDist / MAX_SUBSTEP_DIST));
    const subDx = totalDx / substeps;
    const subDz = totalDz / substeps;

    let curX = this.position.x;
    let curZ = this.position.z;
    for (let s = 0; s < substeps; s++) {
      const res = resolveCapsuleCollisions(
        curX + subDx,
        this.position.y,
        curZ + subDz,
        this.velocityX,
        this.velocityZ,
      );
      curX = res.x;
      curZ = res.z;
      this.velocityX = res.vx;
      this.velocityZ = res.vz;
    }
    this.position.x = curX;
    this.position.z = curZ;

    // Ground & jumpable-surface support detection (allows landing cleanly atop small stones!)
    const supportY = getSupportHeightAt(
      this.position.x,
      this.position.z,
      Math.max(prevY, this.position.y),
    );
    if (this.position.y <= supportY && this.velocityY <= 0) {
      this.position.y = supportY;
      this.velocityY = 0;
      this.grounded = true;
      this.lastGroundedAt = now;
    } else if (this.position.y > supportY + 0.08) {
      this.grounded = false;
    }

    // Safety floor clamp so player can never fall beneath terrain
    const minFloorY = getGroundHeightAt(this.position.x, this.position.z);
    if (this.position.y < minFloorY) {
      this.position.y = minFloorY;
      this.velocityY = 0;
      this.grounded = true;
      this.lastGroundedAt = now;
    }

    // Smoothly rotate character toward movement direction
    const horizSpeed = Math.hypot(this.velocityX, this.velocityZ);
    if (horizSpeed > 0.25) {
      const targetRotY = Math.atan2(this.velocityX, this.velocityZ);
      let diff = targetRotY - this.rotationY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.rotationY += diff * (1 - Math.exp(-12 * dt));
    }

    // Lower-body / full-body locomotion animation state
    if (!this.grounded) {
      this.anim = 'jump';
    } else if (horizSpeed > 5.3) {
      this.anim = 'run';
      onFootstep(true);
    } else if (horizSpeed > 0.35) {
      this.anim = 'walk';
      onFootstep(false);
    } else if (this.emoteOverride && now < this.emoteOverride.until) {
      this.anim = this.emoteOverride.anim;
    } else {
      this.emoteOverride = null;
      this.anim = 'idle';
    }
  }
}
