import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
  AnimationState,
  CharacterAppearance,
  FacialExpression,
  UpperEmoteState,
} from '../../shared/protocol.ts';
import { createChibiFaceTexture, createPolkaDressTexture } from './textures.ts';

/**
 * Character asset status flag.
 * Uses a real Three.js Bone hierarchy (with articulated 2-bone Thigh->Shin legs and
 * upper-body wave blending) + AnimationMixer + KeyframeTrack AnimationClips
 * as a clearly identified stylized chibi procedural rig, while exposing `loadExternalGLB`
 * for drop-in replacement with external rigged GLB/GLTF models.
 */
export const CHARACTER_ASSET_MODE = 'procedural_skeletal_placeholder_v2';

interface CachedClips {
  idle: THREE.AnimationClip;
  walk: THREE.AnimationClip;
  run: THREE.AnimationClip;
  jump: THREE.AnimationClip;
  sit: THREE.AnimationClip;
  sleep: THREE.AnimationClip;
  wave: THREE.AnimationClip;
  highfive: THREE.AnimationClip;
  dance: THREE.AnimationClip;
}

let sharedClips: CachedClips | null = null;
const _waveArmQuat = new THREE.Quaternion();
const _waveHeadQuat = new THREE.Quaternion();
const _waveEuler = new THREE.Euler(0, 0, 0, 'XYZ');

function qTrack(
  boneName: string,
  times: number[],
  eulers: Array<[number, number, number]>,
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'XYZ');
  for (const [rx, ry, rz] of eulers) {
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function vTrack(
  boneName: string,
  times: number[],
  positions: Array<[number, number, number]>,
): THREE.VectorKeyframeTrack {
  const values: number[] = [];
  for (const [x, y, z] of positions) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${boneName}.position`, times, values);
}

function getSharedChibiClips(): CachedClips {
  if (sharedClips) return sharedClips;

  // Hips base Y = 0.44
  const idle = new THREE.AnimationClip('idle', 2.4, [
    vTrack('Hips', [0, 1.2, 2.4], [
      [0, 0.44, 0],
      [0, 0.465, 0],
      [0, 0.44, 0],
    ]),
    qTrack('Hips', [0, 2.4], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 1.2, 2.4], [
      [0.02, 0, 0],
      [-0.02, 0, 0],
      [0.02, 0, 0],
    ]),
    qTrack('Head', [0, 0.8, 1.6, 2.4], [
      [0, 0, 0],
      [0.04, 0.06, 0.02],
      [0.02, -0.05, -0.02],
      [0, 0, 0],
    ]),
    qTrack('LeftArm', [0, 1.2, 2.4], [
      [0, 0, 0.24],
      [0.05, 0, 0.28],
      [0, 0, 0.24],
    ]),
    qTrack('RightArm', [0, 1.2, 2.4], [
      [0, 0, -0.24],
      [-0.05, 0, -0.28],
      [0, 0, -0.24],
    ]),
    qTrack('LeftThigh', [0, 2.4], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftShin', [0, 2.4], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightThigh', [0, 2.4], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightShin', [0, 2.4], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
  ]);

  const walk = new THREE.AnimationClip('walk', 0.8, [
    vTrack('Hips', [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0.44, 0],
      [0, 0.48, 0],
      [0, 0.44, 0],
      [0, 0.48, 0],
      [0, 0.44, 0],
    ]),
    qTrack('Hips', [0, 0.8], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 0.4, 0.8], [
      [0.07, 0.05, 0],
      [0.07, -0.05, 0],
      [0.07, 0.05, 0],
    ]),
    qTrack('Head', [0, 0.4, 0.8], [
      [-0.03, -0.04, 0],
      [-0.03, 0.04, 0],
      [-0.03, -0.04, 0],
    ]),
    qTrack('LeftThigh', [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, 0],
      [-0.52, 0, 0],
      [0, 0, 0],
      [0.48, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftShin', [0, 0.2, 0.4, 0.6, 0.8], [
      [0.12, 0, 0],
      [0.24, 0, 0],
      [0.36, 0, 0],
      [0.08, 0, 0],
      [0.12, 0, 0],
    ]),
    qTrack('RightThigh', [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, 0],
      [0.48, 0, 0],
      [0, 0, 0],
      [-0.52, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightShin', [0, 0.2, 0.4, 0.6, 0.8], [
      [0.36, 0, 0],
      [0.08, 0, 0],
      [0.12, 0, 0],
      [0.24, 0, 0],
      [0.36, 0, 0],
    ]),
    qTrack('LeftArm', [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, 0.26],
      [0.45, 0, 0.26],
      [0, 0, 0.26],
      [-0.45, 0, 0.26],
      [0, 0, 0.26],
    ]),
    qTrack('RightArm', [0, 0.2, 0.4, 0.6, 0.8], [
      [0, 0, -0.26],
      [-0.45, 0, -0.26],
      [0, 0, -0.26],
      [0.45, 0, -0.26],
      [0, 0, -0.26],
    ]),
  ]);

  const run = new THREE.AnimationClip('run', 0.52, [
    vTrack('Hips', [0, 0.13, 0.26, 0.39, 0.52], [
      [0, 0.43, 0],
      [0, 0.52, 0],
      [0, 0.43, 0],
      [0, 0.52, 0],
      [0, 0.43, 0],
    ]),
    qTrack('Hips', [0, 0.52], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 0.26, 0.52], [
      [0.18, 0.08, 0],
      [0.18, -0.08, 0],
      [0.18, 0.08, 0],
    ]),
    qTrack('LeftThigh', [0, 0.13, 0.26, 0.39, 0.52], [
      [0, 0, 0],
      [-0.86, 0, 0],
      [0, 0, 0],
      [0.72, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftShin', [0, 0.13, 0.26, 0.39, 0.52], [
      [0.2, 0, 0],
      [0.42, 0, 0],
      [0.72, 0, 0],
      [0.18, 0, 0],
      [0.2, 0, 0],
    ]),
    qTrack('RightThigh', [0, 0.13, 0.26, 0.39, 0.52], [
      [0, 0, 0],
      [0.72, 0, 0],
      [0, 0, 0],
      [-0.86, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightShin', [0, 0.13, 0.26, 0.39, 0.52], [
      [0.72, 0, 0],
      [0.18, 0, 0],
      [0.2, 0, 0],
      [0.42, 0, 0],
      [0.72, 0, 0],
    ]),
    qTrack('LeftArm', [0, 0.13, 0.26, 0.39, 0.52], [
      [0, 0, 0.35],
      [0.85, 0, 0.35],
      [0, 0, 0.35],
      [-0.85, 0, 0.35],
      [0, 0, 0.35],
    ]),
    qTrack('RightArm', [0, 0.13, 0.26, 0.39, 0.52], [
      [0, 0, -0.35],
      [-0.85, 0, -0.35],
      [0, 0, -0.35],
      [0.85, 0, -0.35],
      [0, 0, -0.35],
    ]),
  ]);

  const jump = new THREE.AnimationClip('jump', 0.7, [
    vTrack('Hips', [0, 0.35, 0.7], [
      [0, 0.46, 0],
      [0, 0.54, 0],
      [0, 0.46, 0],
    ]),
    qTrack('Hips', [0, 0.7], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 0.35, 0.7], [
      [0.08, 0, 0],
      [0.12, 0, 0],
      [0.08, 0, 0],
    ]),
    qTrack('LeftArm', [0, 0.35, 0.7], [
      [-0.2, 0, 1.25],
      [-0.25, 0, 1.48],
      [-0.2, 0, 1.25],
    ]),
    qTrack('RightArm', [0, 0.35, 0.7], [
      [-0.2, 0, -1.25],
      [-0.25, 0, -1.48],
      [-0.2, 0, -1.25],
    ]),
    qTrack('LeftThigh', [0, 0.35, 0.7], [
      [-0.55, 0, 0],
      [-0.7, 0, 0],
      [-0.55, 0, 0],
    ]),
    qTrack('LeftShin', [0, 0.35, 0.7], [
      [0.65, 0, 0],
      [0.82, 0, 0],
      [0.65, 0, 0],
    ]),
    qTrack('RightThigh', [0, 0.35, 0.7], [
      [0.25, 0, 0],
      [0.35, 0, 0],
      [0.25, 0, 0],
    ]),
    qTrack('RightShin', [0, 0.35, 0.7], [
      [0.5, 0, 0],
      [0.65, 0, 0],
      [0.5, 0, 0],
    ]),
  ]);

  // Realistic bent-knee sitting pose: thighs extend forward (~85 deg), shins hang vertically down (~82 deg knee bend)
  const sit = new THREE.AnimationClip('sit', 2.2, [
    vTrack('Hips', [0, 1.1, 2.2], [
      [0, 0.24, 0],
      [0, 0.255, 0],
      [0, 0.24, 0],
    ]),
    qTrack('Hips', [0, 2.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 1.1, 2.2], [
      [-0.04, 0, 0],
      [-0.015, 0, 0],
      [-0.04, 0, 0],
    ]),
    qTrack('Head', [0, 1.1, 2.2], [
      [0.02, 0.04, 0],
      [0.02, -0.04, 0],
      [0.02, 0.04, 0],
    ]),
    qTrack('LeftThigh', [0, 1.1, 2.2], [
      [-1.48, 0.07, 0],
      [-1.45, 0.07, 0],
      [-1.48, 0.07, 0],
    ]),
    qTrack('LeftShin', [0, 1.1, 2.2], [
      [1.42, 0, 0],
      [1.36, 0, 0],
      [1.42, 0, 0],
    ]),
    qTrack('RightThigh', [0, 1.1, 2.2], [
      [-1.48, -0.07, 0],
      [-1.51, -0.07, 0],
      [-1.48, -0.07, 0],
    ]),
    qTrack('RightShin', [0, 1.1, 2.2], [
      [1.42, 0, 0],
      [1.48, 0, 0],
      [1.42, 0, 0],
    ]),
    qTrack('LeftArm', [0, 1.1, 2.2], [
      [-0.42, 0, 0.2],
      [-0.38, 0, 0.22],
      [-0.42, 0, 0.2],
    ]),
    qTrack('RightArm', [0, 1.1, 2.2], [
      [-0.42, 0, -0.2],
      [-0.38, 0, -0.22],
      [-0.42, 0, -0.2],
    ]),
  ]);

  // Peaceful horizontal reclining sleep pose with gentle rhythmic breathing
  const sleep = new THREE.AnimationClip('sleep', 2.8, [
    vTrack('Hips', [0, 1.4, 2.8], [
      [0, 0.24, 0.28],
      [0, 0.268, 0.28],
      [0, 0.24, 0.28],
    ]),
    qTrack('Hips', [0, 2.8], [
      [-Math.PI / 2, 0, 0],
      [-Math.PI / 2, 0, 0],
    ]),
    qTrack('Spine', [0, 1.4, 2.8], [
      [0.03, 0, 0],
      [-0.025, 0, 0],
      [0.03, 0, 0],
    ]),
    qTrack('Head', [0, 1.4, 2.8], [
      [0.07, 0.04, 0.04],
      [0.05, -0.03, -0.02],
      [0.07, 0.04, 0.04],
    ]),
    qTrack('LeftArm', [0, 1.4, 2.8], [
      [0.05, 0, 0.14],
      [0.08, 0, 0.17],
      [0.05, 0, 0.14],
    ]),
    qTrack('RightArm', [0, 1.4, 2.8], [
      [0.05, 0, -0.14],
      [0.08, 0, -0.17],
      [0.05, 0, -0.14],
    ]),
    qTrack('LeftThigh', [0, 2.8], [
      [-0.06, 0.04, 0.04],
      [-0.06, 0.04, 0.04],
    ]),
    qTrack('LeftShin', [0, 2.8], [
      [0.08, 0, 0],
      [0.08, 0, 0],
    ]),
    qTrack('RightThigh', [0, 2.8], [
      [-0.06, -0.04, -0.04],
      [-0.06, -0.04, -0.04],
    ]),
    qTrack('RightShin', [0, 2.8], [
      [0.08, 0, 0],
      [0.08, 0, 0],
    ]),
  ]);

  const wave = new THREE.AnimationClip('wave', 1.2, [
    vTrack('Hips', [0, 0.6, 1.2], [
      [0, 0.44, 0],
      [0, 0.47, 0],
      [0, 0.44, 0],
    ]),
    qTrack('Hips', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Head', [0, 0.3, 0.9, 1.2], [
      [0, 0, 0],
      [0, 0, -0.14],
      [0, 0, 0.1],
      [0, 0, 0],
    ]),
    qTrack('RightArm', [0, 0.25, 0.5, 0.75, 1.0, 1.2], [
      [0, 0, -2.55],
      [0, 0, -2.15],
      [0, 0, -2.65],
      [0, 0, -2.15],
      [0, 0, -2.65],
      [0, 0, -2.55],
    ]),
    qTrack('LeftArm', [0, 1.2], [
      [0, 0, 0.28],
      [0, 0, 0.28],
    ]),
    qTrack('LeftThigh', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftShin', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightThigh', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightShin', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
  ]);

  const highfive = new THREE.AnimationClip('highfive', 1.0, [
    vTrack('Hips', [0, 0.35, 0.7, 1.0], [
      [0, 0.44, 0],
      [0, 0.56, 0],
      [0, 0.45, 0],
      [0, 0.44, 0],
    ]),
    qTrack('Hips', [0, 1.0], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightArm', [0, 0.35, 0.65, 1.0], [
      [-0.6, 0, -0.3],
      [-2.35, 0, -0.25],
      [-1.75, 0, -0.15],
      [-0.4, 0, -0.25],
    ]),
    qTrack('LeftArm', [0, 0.35, 1.0], [
      [0, 0, 0.25],
      [0.2, 0, 0.7],
      [0, 0, 0.25],
    ]),
    qTrack('Spine', [0, 0.35, 1.0], [
      [0, 0, 0],
      [-0.12, 0.18, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftThigh', [0, 1.0], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('LeftShin', [0, 1.0], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightThigh', [0, 1.0], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('RightShin', [0, 1.0], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
  ]);

  const dance = new THREE.AnimationClip('dance', 1.2, [
    vTrack('Hips', [0, 0.3, 0.6, 0.9, 1.2], [
      [0, 0.44, 0],
      [0, 0.52, 0],
      [0, 0.42, 0],
      [0, 0.52, 0],
      [0, 0.44, 0],
    ]),
    qTrack('Hips', [0, 1.2], [
      [0, 0, 0],
      [0, 0, 0],
    ]),
    qTrack('Spine', [0, 0.3, 0.6, 0.9, 1.2], [
      [0, 0, 0.16],
      [0, 0.2, -0.16],
      [0, 0, 0.16],
      [0, -0.2, -0.16],
      [0, 0, 0.16],
    ]),
    qTrack('Head', [0, 0.3, 0.6, 0.9, 1.2], [
      [0, 0, -0.15],
      [0.08, 0.12, 0.15],
      [0, 0, -0.15],
      [0.08, -0.12, 0.15],
      [0, 0, -0.15],
    ]),
    qTrack('LeftArm', [0, 0.3, 0.6, 0.9, 1.2], [
      [-0.3, 0, 2.2],
      [0.3, 0, 0.7],
      [-0.3, 0, 2.2],
      [0.3, 0, 0.7],
      [-0.3, 0, 2.2],
    ]),
    qTrack('RightArm', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.3, 0, -0.7],
      [-0.3, 0, -2.2],
      [0.3, 0, -0.7],
      [-0.3, 0, -2.2],
      [0.3, 0, -0.7],
    ]),
    qTrack('LeftThigh', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.18, 0, 0.1],
      [-0.38, 0, 0],
      [0.18, 0, 0.1],
      [-0.25, 0, 0.08],
      [0.18, 0, 0.1],
    ]),
    qTrack('LeftShin', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.1, 0, 0],
      [0.45, 0, 0],
      [0.1, 0, 0],
      [0.32, 0, 0],
      [0.1, 0, 0],
    ]),
    qTrack('RightThigh', [0, 0.3, 0.6, 0.9, 1.2], [
      [-0.38, 0, 0],
      [0.18, 0, -0.1],
      [-0.25, 0, -0.08],
      [0.18, 0, -0.1],
      [-0.38, 0, 0],
    ]),
    qTrack('RightShin', [0, 0.3, 0.6, 0.9, 1.2], [
      [0.45, 0, 0],
      [0.1, 0, 0],
      [0.32, 0, 0],
      [0.1, 0, 0],
      [0.45, 0, 0],
    ]),
  ]);

  sharedClips = { idle, walk, run, jump, sit, sleep, wave, highfive, dance };
  return sharedClips;
}

export class CharacterRig {
  readonly group = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;

  private rootBone: THREE.Bone;
  private hipsBone: THREE.Bone;
  private spineBone: THREE.Bone;
  private headBone: THREE.Bone;
  private leftArmBone: THREE.Bone;
  private rightArmBone: THREE.Bone;
  private leftThighBone: THREE.Bone;
  private leftShinBone: THREE.Bone;
  private rightThighBone: THREE.Bone;
  private rightShinBone: THREE.Bone;
  private shadowPlane: THREE.Mesh;

  private actions: Record<AnimationState, THREE.AnimationAction>;
  private currentAnim: AnimationState = 'idle';
  private upperEmote: UpperEmoteState = 'none';
  private waveWeight = 0;
  private wavePhase = 0;

  private headMesh!: THREE.Mesh;
  private headMat!: THREE.MeshStandardMaterial;
  private faceTex: THREE.CanvasTexture | null = null;
  private dressTex: THREE.CanvasTexture | null = null;
  private hairGroup = new THREE.Group();
  private outfitGroup = new THREE.Group();
  private coffeeCupGroup = new THREE.Group();

  private skinMat!: THREE.MeshStandardMaterial;
  private hairMat!: THREE.MeshStandardMaterial;
  private primaryMat!: THREE.MeshStandardMaterial;
  private accentMat!: THREE.MeshStandardMaterial;
  private shoeMat!: THREE.MeshStandardMaterial;

  private nameSprite: THREE.Sprite | null = null;
  private nameTex: THREE.CanvasTexture | null = null;
  private chatSprite: THREE.Sprite | null = null;
  private chatTex: THREE.CanvasTexture | null = null;
  private chatHideAt = 0;

  private lastAppearanceKey = '';
  private lastNameKey = '';

  constructor(
    name: string,
    appearance: CharacterAppearance,
    contactShadowTex: THREE.CanvasTexture,
    isHost = false,
  ) {
    // Grounded soft contact shadow (hidden while seated so it doesn't float on chair cushions)
    const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });
    this.shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowPlane.rotation.x = -Math.PI / 2;
    this.shadowPlane.position.y = 0.025;
    this.group.add(this.shadowPlane);

    // Real skeletal Bone hierarchy with articulated 2-bone legs
    this.rootBone = new THREE.Bone();
    this.rootBone.name = 'Root';

    this.hipsBone = new THREE.Bone();
    this.hipsBone.name = 'Hips';
    this.hipsBone.position.set(0, 0.44, 0);
    this.rootBone.add(this.hipsBone);

    this.spineBone = new THREE.Bone();
    this.spineBone.name = 'Spine';
    this.spineBone.position.set(0, 0.16, 0);
    this.hipsBone.add(this.spineBone);

    this.headBone = new THREE.Bone();
    this.headBone.name = 'Head';
    this.headBone.position.set(0, 0.48, 0);
    this.spineBone.add(this.headBone);

    this.leftArmBone = new THREE.Bone();
    this.leftArmBone.name = 'LeftArm';
    this.leftArmBone.position.set(0.24, 0.34, 0);
    this.spineBone.add(this.leftArmBone);

    this.rightArmBone = new THREE.Bone();
    this.rightArmBone.name = 'RightArm';
    this.rightArmBone.position.set(-0.24, 0.34, 0);
    this.spineBone.add(this.rightArmBone);

    this.leftThighBone = new THREE.Bone();
    this.leftThighBone.name = 'LeftThigh';
    this.leftThighBone.position.set(0.11, -0.02, 0);
    this.hipsBone.add(this.leftThighBone);

    this.leftShinBone = new THREE.Bone();
    this.leftShinBone.name = 'LeftShin';
    this.leftShinBone.position.set(0, -0.19, 0);
    this.leftThighBone.add(this.leftShinBone);

    this.rightThighBone = new THREE.Bone();
    this.rightThighBone.name = 'RightThigh';
    this.rightThighBone.position.set(-0.11, -0.02, 0);
    this.hipsBone.add(this.rightThighBone);

    this.rightShinBone = new THREE.Bone();
    this.rightShinBone.name = 'RightShin';
    this.rightShinBone.position.set(0, -0.19, 0);
    this.rightThighBone.add(this.rightShinBone);

    this.group.add(this.rootBone);

    // Materials with realistic roughness contrast
    this.skinMat = new THREE.MeshStandardMaterial({
      color: appearance.skinTone,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: appearance.hairColor,
      roughness: 0.45,
      metalness: 0.12,
    });
    this.primaryMat = new THREE.MeshStandardMaterial({
      color: appearance.primaryColor,
      roughness: 0.65,
      metalness: 0.06,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: appearance.accentColor,
      roughness: 0.55,
      metalness: 0.08,
    });
    this.shoeMat = new THREE.MeshStandardMaterial({
      color: '#3b2b29',
      roughness: 0.4,
      metalness: 0.12,
    });

    this.buildBodyMeshes();
    this.buildCoffeeProp();

    // AnimationMixer + KeyframeTrack clips
    this.mixer = new THREE.AnimationMixer(this.rootBone);
    const clips = getSharedChibiClips();
    this.actions = {
      idle: this.mixer.clipAction(clips.idle),
      walk: this.mixer.clipAction(clips.walk),
      run: this.mixer.clipAction(clips.run),
      jump: this.mixer.clipAction(clips.jump),
      sit: this.mixer.clipAction(clips.sit),
      sleep: this.mixer.clipAction(clips.sleep),
      wave: this.mixer.clipAction(clips.wave),
      highfive: this.mixer.clipAction(clips.highfive),
      dance: this.mixer.clipAction(clips.dance),
    };
    this.actions.idle.play();

    this.applyAppearance(appearance, appearance.expression);
    this.setNameTag(name, isHost);
  }

  /**
   * Extensible hook for drop-in GLB/GLTF character replacement.
   */
  async loadExternalGLB(url: string): Promise<boolean> {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      this.rootBone.visible = false;
      this.group.add(gltf.scene);
      return true;
    } catch {
      return false;
    }
  }

  applyAppearance(appearance: CharacterAppearance, expression: FacialExpression): void {
    const key = `${appearance.skinTone}|${appearance.hairStyle}|${appearance.hairColor}|${appearance.outfitStyle}|${appearance.primaryColor}|${appearance.accentColor}|${expression}`;
    if (key === this.lastAppearanceKey) return;
    this.lastAppearanceKey = key;

    this.skinMat.color.set(appearance.skinTone);
    this.hairMat.color.set(appearance.hairColor);
    this.primaryMat.color.set(appearance.primaryColor);
    this.accentMat.color.set(appearance.accentColor);

    if (this.faceTex) this.faceTex.dispose();
    this.faceTex = createChibiFaceTexture(appearance.skinTone, expression);
    this.headMat.map = this.faceTex;
    this.headMat.needsUpdate = true;

    this.rebuildHair(appearance.hairStyle);
    this.rebuildOutfit(appearance);
  }

  setAnimation(nextAnim: AnimationState): void {
    if (nextAnim === this.currentAnim) return;
    const prevAction = this.actions[this.currentAnim];
    const nextAction = this.actions[nextAnim] ?? this.actions.idle;

    nextAction.reset();
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    prevAction.crossFadeTo(nextAction, 0.16, true);
    this.currentAnim = nextAnim;
    this.shadowPlane.visible = nextAnim !== 'sit' && nextAnim !== 'sleep';
    this.syncOverlayHeights();
  }

  private syncOverlayHeights(): void {
    const sleeping = this.currentAnim === 'sleep';
    if (this.nameSprite) {
      this.nameSprite.position.y = sleeping ? 1.42 : 1.98;
    }
    if (this.chatSprite) {
      this.chatSprite.position.y = sleeping ? 1.98 : 2.62;
    }
  }

  /**
   * Upper-body masked hand-wave layer: blends cleanly on top of idle, walk, run, jump, or sit
   * without interrupting lower-body locomotion!
   */
  setUpperEmote(upperEmote: UpperEmoteState): void {
    if (upperEmote === 'wave' && this.upperEmote !== 'wave') {
      this.wavePhase = 0;
    }
    this.upperEmote = upperEmote;
  }

  setHoldingItem(item: string | null): void {
    this.coffeeCupGroup.visible = item === 'coffee';
  }

  setNameTag(name: string, isHost: boolean): void {
    const cleaned = name.trim();
    const key = `${cleaned}|${isHost}`;
    if (key === this.lastNameKey) return;
    this.lastNameKey = key;

    if (!cleaned) {
      if (this.nameSprite) this.nameSprite.visible = false;
      return;
    }

    const canvasW = 360;
    const canvasH = 68;
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvasW, canvasH);

    const displayName = isHost ? `★ ${cleaned}` : cleaned;

    ctx.font = '700 25px "Plus Jakarta Sans", sans-serif';
    const nameMeasure = ctx.measureText(displayName).width;

    const boxW = Math.min(336, Math.max(126, nameMeasure + 36));
    const boxH = 44;
    const x = (canvasW - boxW) / 2;
    const y = (canvasH - boxH) / 2;

    ctx.fillStyle = 'rgba(18, 15, 34, 0.84)';
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, 14);
    ctx.fill();

    ctx.strokeStyle = isHost ? 'rgba(247, 198, 95, 0.85)' : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 25px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = isHost ? '#fde68a' : '#f8f5ef';
    ctx.fillText(displayName, canvasW / 2, canvasH / 2 + 1, boxW - 22);

    if (this.nameTex) this.nameTex.dispose();
    this.nameTex = new THREE.CanvasTexture(canvas);
    this.nameTex.colorSpace = THREE.SRGBColorSpace;

    const spriteW = 1.72;
    const spriteH = 0.34;
    const spriteY = this.currentAnim === 'sleep' ? 1.42 : 1.98;

    if (!this.nameSprite) {
      const mat = new THREE.SpriteMaterial({
        map: this.nameTex,
        transparent: true,
        depthWrite: false,
      });
      this.nameSprite = new THREE.Sprite(mat);
      this.nameSprite.scale.set(spriteW, spriteH, 1);
      this.nameSprite.position.set(0, spriteY, 0);
      this.group.add(this.nameSprite);
    } else {
      this.nameSprite.visible = true;
      this.nameSprite.scale.set(spriteW, spriteH, 1);
      this.nameSprite.position.set(0, spriteY, 0);
      (this.nameSprite.material as THREE.SpriteMaterial).map = this.nameTex;
      (this.nameSprite.material as THREE.SpriteMaterial).needsUpdate = true;
    }
  }

  showChatBubble(text: string): void {
    const canvas = document.createElement('canvas');
    canvas.width = 440;
    canvas.height = 110;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 440, 110);

    const clipped = text.length > 44 ? `${text.slice(0, 43)}…` : text;
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    const boxW = Math.min(416, Math.max(120, ctx.measureText(clipped).width + 44));
    const bx = (440 - boxW) / 2;

    ctx.fillStyle = 'rgba(252, 248, 240, 0.96)';
    ctx.beginPath();
    ctx.roundRect(bx, 14, boxW, 64, 18);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(210, 77);
    ctx.lineTo(220, 94);
    ctx.lineTo(230, 77);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1f1b33';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clipped, 220, 47, boxW - 26);

    if (this.chatTex) this.chatTex.dispose();
    this.chatTex = new THREE.CanvasTexture(canvas);
    this.chatTex.colorSpace = THREE.SRGBColorSpace;

    const chatY = this.currentAnim === 'sleep' ? 1.98 : 2.62;
    if (!this.chatSprite) {
      const mat = new THREE.SpriteMaterial({
        map: this.chatTex,
        transparent: true,
        depthWrite: false,
      });
      this.chatSprite = new THREE.Sprite(mat);
      this.chatSprite.scale.set(2.4, 0.6, 1);
      this.chatSprite.position.set(0, chatY, 0);
      this.group.add(this.chatSprite);
    } else {
      this.chatSprite.position.set(0, chatY, 0);
      (this.chatSprite.material as THREE.SpriteMaterial).map = this.chatTex;
      (this.chatSprite.material as THREE.SpriteMaterial).needsUpdate = true;
      this.chatSprite.visible = true;
    }

    this.chatHideAt = performance.now() + 5500;
  }

  update(delta: number): void {
    this.mixer.update(delta);

    // Upper-body masked hand-wave overlay (runs cleanly alongside idle, walk, run, jump, sit)
    const targetWeight = this.upperEmote === 'wave' ? 1 : 0;
    const blendRate = targetWeight > this.waveWeight ? 14 : 10;
    this.waveWeight += (targetWeight - this.waveWeight) * (1 - Math.exp(-blendRate * delta));

    if (this.waveWeight > 0.005) {
      this.wavePhase += delta * 11.5;
      const swing = Math.sin(this.wavePhase) * 0.34;
      // Raise right arm overhead and wave sideways
      _waveEuler.set(-0.22, 0.08, -2.52 + swing);
      _waveArmQuat.setFromEuler(_waveEuler);
      this.rightArmBone.quaternion.slerp(_waveArmQuat, this.waveWeight);

      // Subtle cheerful head tilt synchronized with the wave
      _waveEuler.set(0.03, 0.06, -0.11 + Math.sin(this.wavePhase * 0.5) * 0.05);
      _waveHeadQuat.setFromEuler(_waveEuler);
      this.headBone.quaternion.slerp(_waveHeadQuat, this.waveWeight * 0.55);
    }

    if (this.chatSprite && this.chatSprite.visible && performance.now() > this.chatHideAt) {
      this.chatSprite.visible = false;
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
    if (this.faceTex) this.faceTex.dispose();
    if (this.dressTex) this.dressTex.dispose();
    if (this.nameTex) this.nameTex.dispose();
    if (this.chatTex) this.chatTex.dispose();

    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
  }

  private buildBodyMeshes(): void {
    // Large expressive chibi head
    const headGeo = new THREE.SphereGeometry(0.36, 28, 22);
    this.headMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0.02,
    });
    this.headMesh = new THREE.Mesh(headGeo, this.headMat);
    this.headMesh.position.set(0, 0.28, 0);
    this.headMesh.rotation.y = -Math.PI / 2;
    this.headMesh.castShadow = true;
    this.headMesh.receiveShadow = true;
    this.headBone.add(this.headMesh);

    // Cute ears
    const earGeo = new THREE.SphereGeometry(0.065, 12, 10);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.skinMat);
      ear.position.set(side * 0.34, 0.25, -0.02);
      ear.castShadow = true;
      this.headBone.add(ear);
    }

    // Hair mount
    this.hairGroup.position.set(0, 0.28, 0);
    this.headBone.add(this.hairGroup);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 12), this.skinMat);
    neck.position.set(0, 0.44, 0);
    this.spineBone.add(neck);

    // Outfit mount on spine
    this.spineBone.add(this.outfitGroup);

    // Arms + cute rounded hands
    const buildArm = (parent: THREE.Bone) => {
      const sleeve = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.068, 0.16, 8, 12),
        this.accentMat,
      );
      sleeve.position.set(0, -0.11, 0);
      sleeve.castShadow = true;
      parent.add(sleeve);

      const forearm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.056, 0.12, 8, 12),
        this.skinMat,
      );
      forearm.position.set(0, -0.25, 0);
      forearm.castShadow = true;
      parent.add(forearm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 10), this.skinMat);
      hand.position.set(0, -0.34, 0);
      parent.add(hand);
    };
    buildArm(this.leftArmBone);
    buildArm(this.rightArmBone);

    // Articulated 2-bone legs (Thigh -> Shin + Shoe) so sitting bends knees cleanly
    const buildArticulatedLeg = (thighBone: THREE.Bone, shinBone: THREE.Bone) => {
      const thigh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.072, 0.1, 8, 12),
        this.accentMat,
      );
      thigh.position.set(0, -0.095, 0);
      thigh.castShadow = true;
      thighBone.add(thigh);

      const shin = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.06, 0.1, 8, 12),
        this.accentMat,
      );
      shin.position.set(0, -0.09, 0);
      shin.castShadow = true;
      shinBone.add(shin);

      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.092, 14, 10), this.shoeMat);
      shoe.scale.set(0.95, 0.65, 1.35);
      shoe.position.set(0, -0.17, 0.045);
      shoe.castShadow = true;
      shinBone.add(shoe);
    };
    buildArticulatedLeg(this.leftThighBone, this.leftShinBone);
    buildArticulatedLeg(this.rightThighBone, this.rightShinBone);
  }

  private buildCoffeeProp(): void {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.042, 0.13, 12),
      new THREE.MeshStandardMaterial({ color: '#f7efe3', roughness: 0.4 }),
    );
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.051, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: '#9f613b', roughness: 0.8 }),
    );
    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: '#332421', roughness: 0.5 }),
    );
    lid.position.y = 0.072;
    this.coffeeCupGroup.add(cup, sleeve, lid);
    this.coffeeCupGroup.position.set(0, -0.35, 0.08);
    this.coffeeCupGroup.visible = false;
    this.rightArmBone.add(this.coffeeCupGroup);
  }

  private rebuildHair(style: CharacterAppearance['hairStyle']): void {
    while (this.hairGroup.children.length > 0) {
      const c = this.hairGroup.children.pop()!;
      if (c instanceof THREE.Mesh) c.geometry.dispose();
    }

    // Main hair dome cap
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.382, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62),
      this.hairMat,
    );
    cap.position.set(0, 0.025, -0.02);
    cap.castShadow = true;
    this.hairGroup.add(cap);

    // Back hair coverage
    const back = new THREE.Mesh(
      new THREE.SphereGeometry(0.375, 22, 16, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.35, Math.PI * 0.52),
      this.hairMat,
    );
    back.rotation.y = Math.PI;
    back.position.set(0, -0.02, -0.02);
    back.castShadow = true;
    this.hairGroup.add(back);

    // Stylish bangs across forehead
    for (let i = -2; i <= 2; i++) {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), this.hairMat);
      bang.scale.set(0.95, 0.68, 0.55);
      bang.position.set(i * 0.11, 0.21 - Math.abs(i) * 0.025, 0.31 - Math.abs(i) * 0.03);
      this.hairGroup.add(bang);
    }

    if (style === 'braid') {
      // Long braided ponytail down the back (inspired by sister character in reference video)
      const tieMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4 });
      for (let i = 0; i < 5; i++) {
        const seg = new THREE.Mesh(
          new THREE.SphereGeometry(0.09 - i * 0.01, 12, 10),
          this.hairMat,
        );
        seg.position.set(0, -0.08 - i * 0.11, -0.37 - i * 0.02);
        seg.castShadow = true;
        this.hairGroup.add(seg);
      }
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.02, 8, 16), tieMat);
      ribbon.position.set(0, -0.52, -0.45);
      this.hairGroup.add(ribbon);
    } else if (style === 'buns') {
      for (const side of [-1, 1]) {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), this.hairMat);
        bun.position.set(side * 0.31, 0.28, -0.08);
        bun.castShadow = true;
        this.hairGroup.add(bun);
      }
    } else if (style === 'bob') {
      for (const side of [-1, 1]) {
        const cheekLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.2, 8, 12), this.hairMat);
        cheekLock.position.set(side * 0.31, -0.05, 0.04);
        cheekLock.castShadow = true;
        this.hairGroup.add(cheekLock);
      }
    } else {
      // Classic parted swoosh
      const swoop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), this.hairMat);
      swoop.scale.set(1.3, 0.55, 0.8);
      swoop.position.set(0.12, 0.32, 0.18);
      swoop.rotation.z = -0.25;
      this.hairGroup.add(swoop);
    }
  }

  private rebuildOutfit(appearance: CharacterAppearance): void {
    while (this.outfitGroup.children.length > 0) {
      const c = this.outfitGroup.children.pop()!;
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        if (c.material instanceof THREE.Material && c.material !== this.primaryMat && c.material !== this.accentMat) {
          c.material.dispose();
        }
      }
    }
    if (this.dressTex) {
      this.dressTex.dispose();
      this.dressTex = null;
    }

    if (appearance.outfitStyle === 'polka_dress') {
      // Flared polka-dot dress (inspired by reference video)
      this.dressTex = createPolkaDressTexture(appearance.primaryColor, appearance.accentColor);
      const dressMat = new THREE.MeshStandardMaterial({
        map: this.dressTex,
        roughness: 0.7,
        metalness: 0.04,
      });
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.31, 0.56, 20),
        dressMat,
      );
      skirt.position.set(0, 0.14, 0);
      skirt.castShadow = true;
      this.outfitGroup.add(skirt);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.145, 0.03, 8, 18),
        this.accentMat,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.39, 0);
      this.outfitGroup.add(collar);
    } else if (appearance.outfitStyle === 'festive_tunic') {
      // Layered festive vest over cream kurta (inspired by brother character in reference video)
      const baseShirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.21, 0.48, 18),
        this.accentMat,
      );
      baseShirt.position.set(0, 0.18, 0);
      baseShirt.castShadow = true;
      this.outfitGroup.add(baseShirt);

      const vest = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185, 0.215, 0.36, 18),
        this.primaryMat,
      );
      vest.position.set(0, 0.23, 0);
      vest.castShadow = true;
      this.outfitGroup.add(vest);

      // Gold button accents
      const btnMat = new THREE.MeshStandardMaterial({
        color: '#fde047',
        roughness: 0.25,
        metalness: 0.8,
      });
      for (let i = 0; i < 3; i++) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), btnMat);
        btn.position.set(0, 0.31 - i * 0.08, 0.2);
        this.outfitGroup.add(btn);
      }
    } else {
      // Cozy sweater or coastal shirt
      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.175, 0.21, 0.44, 18),
        this.primaryMat,
      );
      torso.position.set(0, 0.2, 0);
      torso.castShadow = true;
      this.outfitGroup.add(torso);

      const scarf = new THREE.Mesh(
        new THREE.TorusGeometry(0.155, 0.036, 10, 18),
        this.accentMat,
      );
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.38, 0);
      this.outfitGroup.add(scarf);
    }
  }
}
