import * as THREE from 'three';
import type { Collider, PhysicsSystem } from '@/systems/PhysicsSystem';
import type { Point } from './layout';

export type TideTier = 'low' | 'mid' | 'high';
export const TIDE_TIERS: readonly TideTier[] = ['low', 'mid', 'high'];

export const LOW_WATER = 0.02;
export const MID_WATER = 1.05;
export const HIGH_WATER = 1.82;
export const TIDE_LEVELS: Record<TideTier, number> = {
  low: LOW_WATER,
  mid: MID_WATER,
  high: HIGH_WATER,
};

export const TIDE_TRANSITION_SEC = 4.5;
export const BARGE_PUSH_SEC = 2.4;
export const LOCK_CHARGE_SEC = 1.5;
export const GATE_OPEN_SEC = 2.4;

export const CLOISTER_SAFE: Point = [9.5, 2.0, 4.2];
export const SLUICE_CONTROL: Point = [8.4, 2.0, 4.2];
export const CLUE_POS: Point = [-9.6, 0.35, -10.5];
export const PORTAL_LENS: Point = [0, 9.4, -25.2];
export const GATE_POS: Point = [0, 2.0, -29.6];
export const PIER_END: Point = [2.2, 2.0, -12.0];

export const BARGE_START_Z = -5.5;
export const BARGE_SLOT_Z = -12.0;
export const MIRROR_STEPS = 6;
export const MIRROR_TARGET_STEP = 0;
const MIRROR_START_STEP = 2;

export class NavePuzzles {
  tide: TideTier = 'high';
  waterLevel: number = HIGH_WATER;
  bargeZ: number = BARGE_START_Z;
  mirrorStep = MIRROR_START_STEP;
  lockCharge = 0;
  gateOpen = false;
  gateProgress = 0;
  clueRead = false;

  private tideFrom: number = HIGH_WATER;
  private tideTime = TIDE_TRANSITION_SEC;
  private bargeFrom: number = BARGE_START_Z;
  private bargeTarget: number = BARGE_START_Z;
  private bargeTime = BARGE_PUSH_SEC;

  get tideTransitioning(): boolean {
    return this.tideTime < TIDE_TRANSITION_SEC;
  }

  get bargeMoving(): boolean {
    return this.bargeTime < BARGE_PUSH_SEC;
  }

  get bargeAtSlot(): boolean {
    return Math.abs(this.bargeZ - BARGE_SLOT_Z) < 0.05 && !this.bargeMoving;
  }

  get mirrorAligned(): boolean {
    return this.mirrorStep === MIRROR_TARGET_STEP;
  }

  get mirrorAngleRad(): number {
    return (this.mirrorStep * Math.PI * 2) / MIRROR_STEPS;
  }

  get bargeDeckY(): number {
    return Math.max(0.98, this.waterLevel + 0.95);
  }

  get canPushBarge(): boolean {
    return this.tide === 'low' && !this.tideTransitioning && !this.bargeMoving && !this.bargeAtSlot;
  }

  get canBoardBarge(): boolean {
    return this.tide === 'mid' && !this.tideTransitioning && this.bargeAtSlot;
  }

  get beamActive(): boolean {
    return this.bargeAtSlot && this.mirrorAligned && this.tide === 'high' && !this.tideTransitioning;
  }

  get bargePushPos(): Point {
    return [0, 0.35, this.bargeZ + 2.7];
  }

  get mirrorControlPos(): Point {
    return [0, 2.0, BARGE_SLOT_Z];
  }

  setTide(tier: TideTier): boolean {
    if (this.tide === tier && !this.tideTransitioning) return false;
    this.tideFrom = this.waterLevel;
    this.tide = tier;
    this.tideTime = 0;
    return true;
  }

  cycleTide(dir: 1 | -1): boolean {
    const idx = TIDE_TIERS.indexOf(this.tide);
    const next = TIDE_TIERS[(idx + dir + TIDE_TIERS.length) % TIDE_TIERS.length]!;
    return this.setTide(next);
  }

  pushBarge(): boolean {
    if (!this.canPushBarge) return false;
    this.bargeFrom = this.bargeZ;
    this.bargeTarget = BARGE_SLOT_Z;
    this.bargeTime = 0;
    return true;
  }

  rotateMirror(dir: 1 | -1): boolean {
    if (!this.canBoardBarge) return false;
    this.mirrorStep = (this.mirrorStep + dir + MIRROR_STEPS) % MIRROR_STEPS;
    return true;
  }

  resetMirror(): void {
    this.mirrorStep = MIRROR_START_STEP;
  }

  reset(): void {
    this.tide = 'high';
    this.waterLevel = HIGH_WATER;
    this.tideFrom = HIGH_WATER;
    this.tideTime = TIDE_TRANSITION_SEC;
    this.bargeZ = BARGE_START_Z;
    this.bargeFrom = BARGE_START_Z;
    this.bargeTarget = BARGE_START_Z;
    this.bargeTime = BARGE_PUSH_SEC;
    this.resetMirror();
    this.lockCharge = 0;
    this.gateOpen = false;
    this.gateProgress = 0;
  }

  finish(): void {
    this.tide = 'high';
    this.waterLevel = HIGH_WATER;
    this.tideFrom = HIGH_WATER;
    this.tideTime = TIDE_TRANSITION_SEC;
    this.bargeZ = BARGE_SLOT_Z;
    this.bargeFrom = BARGE_SLOT_Z;
    this.bargeTarget = BARGE_SLOT_Z;
    this.bargeTime = BARGE_PUSH_SEC;
    this.mirrorStep = MIRROR_TARGET_STEP;
    this.lockCharge = 1;
    this.gateOpen = true;
    this.gateProgress = 1;
  }

  inBasin(pos: THREE.Vector3): boolean {
    return pos.x < 7.2 && pos.z > -25.8 && pos.z < 12;
  }

  isColdWater(pos: THREE.Vector3): boolean {
    return this.inBasin(pos) && pos.y < this.waterLevel - 0.32;
  }

  fixedUpdate(dt: number): { beamJustConnected: boolean; gateJustOpened: boolean; bargeJustLocked: boolean } {
    let bargeJustLocked = false;
    let beamJustConnected = false;
    let gateJustOpened = false;

    const wasBeam = this.beamActive;
    if (this.tideTime < TIDE_TRANSITION_SEC) {
      this.tideTime = Math.min(TIDE_TRANSITION_SEC, this.tideTime + dt);
      const f = THREE.MathUtils.smoothstep(this.tideTime, 0, TIDE_TRANSITION_SEC);
      this.waterLevel = THREE.MathUtils.lerp(this.tideFrom, TIDE_LEVELS[this.tide], f);
    }
    if (!wasBeam && this.beamActive) beamJustConnected = true;

    if (this.bargeTime < BARGE_PUSH_SEC) {
      this.bargeTime = Math.min(BARGE_PUSH_SEC, this.bargeTime + dt);
      const f = THREE.MathUtils.smoothstep(this.bargeTime, 0, BARGE_PUSH_SEC);
      this.bargeZ = THREE.MathUtils.lerp(this.bargeFrom, this.bargeTarget, f);
      if (this.bargeTime >= BARGE_PUSH_SEC && Math.abs(this.bargeZ - BARGE_SLOT_Z) < 0.05) {
        bargeJustLocked = true;
      }
    }

    if (this.beamActive && !this.gateOpen) {
      this.lockCharge = Math.min(1, this.lockCharge + dt / LOCK_CHARGE_SEC);
      if (this.lockCharge >= 1) {
        this.gateOpen = true;
        gateJustOpened = true;
      }
    } else if (!this.gateOpen) {
      this.lockCharge = Math.max(0, this.lockCharge - dt * 1.5);
    }

    if (this.gateOpen && this.gateProgress < 1) {
      this.gateProgress = Math.min(1, this.gateProgress + dt / GATE_OPEN_SEC);
    }

    return { beamJustConnected, gateJustOpened, bargeJustLocked };
  }
}

export interface NaveColliders {
  readonly bargeDeck: Collider;
  readonly bargeHull: Collider;
  readonly pierStop: Collider;
  readonly waveGate: Collider;
  sync(puzzles: NavePuzzles): void;
}

function boxCollider(physics: PhysicsSystem, center: Point, size: Point): Collider {
  const half = [size[0] / 2, size[1] / 2, size[2] / 2] as const;
  return physics.addBox(new THREE.Box3(
    new THREE.Vector3(center[0] - half[0], center[1] - half[1], center[2] - half[2]),
    new THREE.Vector3(center[0] + half[0], center[1] + half[1], center[2] + half[2]),
  ));
}

export function addNaveColliders(physics: PhysicsSystem): NaveColliders {
  // Walkable floating barge deck at Mid Tide when docked in the skylight slot (y = 2.00 flush with pier)
  const bargeDeck = boxCollider(physics, [0, 1.82, BARGE_SLOT_Z], [3.4, 0.36, 4.8]);
  // Solid grounded barge hull collider at Low Tide (follows bargeZ dynamically as the barge is pushed)
  const bargeHullMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.3, 4.7));
  bargeHullMesh.position.set(0, 0.67, BARGE_START_Z);
  bargeHullMesh.updateMatrixWorld(true);
  const bargeHull = physics.addMesh(bargeHullMesh, { dynamic: true, name: 'ch3-barge-hull' });
  // Safety bar across the end of the east boarding pier whenever the barge is not docked at Mid Tide
  const pierStop = boxCollider(physics, [1.65, 2.55, BARGE_SLOT_Z], [0.24, 1.2, 2.6]);
  // Heavy stone Wave-Lock Gate blocking the north cliff stairs until the light-lock activates
  const waveGate = boxCollider(physics, [0, 4.5, -29.6], [4.4, 5.2, 0.9]);

  // Guardrails along the 3 open edges of the barge deck when boarded at Mid Tide
  const bargeNorth = boxCollider(physics, [0, 2.55, BARGE_SLOT_Z - 2.35], [3.4, 1.1, 0.2]);
  const bargeSouth = boxCollider(physics, [0, 2.55, BARGE_SLOT_Z + 2.35], [3.4, 1.1, 0.2]);
  const bargeWest = boxCollider(physics, [-1.65, 2.55, BARGE_SLOT_Z], [0.2, 1.1, 4.8]);

  const sync = (p: NavePuzzles): void => {
    const boardable = p.canBoardBarge;
    bargeDeck.enabled = boardable;
    bargeNorth.enabled = boardable;
    bargeSouth.enabled = boardable;
    bargeWest.enabled = boardable;
    bargeHullMesh.position.set(0, p.bargeDeckY - 0.35, p.bargeZ);
    bargeHullMesh.updateMatrixWorld(true);
    bargeHull.enabled = !boardable;
    pierStop.enabled = !boardable;
    waveGate.enabled = !p.gateOpen;
  };

  return { bargeDeck, bargeHull, pierStop, waveGate, sync };
}
