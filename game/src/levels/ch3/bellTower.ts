import * as THREE from 'three';
import type { Point } from './layout';
import { TOWER_CENTER } from './layout';

const CX = TOWER_CENTER.x;
const Y0 = TOWER_CENTER.baseY; // 11.0
const CZ = TOWER_CENTER.z;     // -92.0
const Y2 = Y0 + 8.0;           // 19.0
const Y2B = Y0 + 12.0;         // 23.0
const Y2C = Y0 + 16.0;         // 27.0
const Y3 = Y0 + 20.0;          // 31.0

export const TOWER_SAFE: Point = [CX, Y0, CZ + 8.5];
export const S2_RETURN_POS: Point = [CX, Y0, -78.2];

// Level 1 (y = 11.0): Tidal Counterweight Chamber
export const WELL_SLUICE_POS: Point = [CX - 3.2, Y0, CZ + 3.8];
export const BASE_MIRROR_POS: Point = [CX + 3.0, Y0, CZ + 2.4];
export const MIRROR_BODY_RADIUS = 0.54;
export const MIRROR_BODY_HEIGHT = 1.6;
export const EAST_WINDOW_LIGHT: Point = [CX + 5.7, Y0 + 2.6, CZ];
export const SHAFT_BASE_POINT: Point = [CX, Y0 + 2.2, CZ];

// Level 2 (y = 19.0..27.0): Open-Air Giant Bell Chamber (single upward climb, zero backtracking)
export const SOUTH_MIRROR_POS: Point = [CX + 2.4, Y2, CZ + 4.4];
export const NORTH_MIRROR_POS: Point = [CX - 2.4, Y2B, CZ - 4.4];
export const BELL_WINCH_POS: Point = [CX, Y2C, CZ + 4.4];
export const MAIN_BELL_PIVOT: Point = [CX, Y2 + 7.2, CZ];

// Level 3 (y = 31.0): Octagonal Lantern Room & Outer Gallery
export const LANTERN_CENTER: Point = [CX - 0.6, Y3 + 2.6, CZ];
export const IGNITION_LEVER_POS: Point = [CX + 2.3, Y3, CZ];

// Tidal counterweight constants
export const WELL_LOW_WATER = Y0 - 0.8;   // 10.2 (silt-jammed low tide)
export const WELL_HIGH_WATER = Y0 + 0.65; // 11.65 (counterweight floated free)
export const WELL_FLOOD_SEC = 3.0;

// Rotatable guide-mirror constants (6 detents across full 360 deg = 60 deg per detent)
export const MIRROR_STEPS = 6;
export const MIRROR_TARGET_STEP = 0;
export const BASE_MIRROR_START = 2;
export const SOUTH_MIRROR_START = 4;
export const NORTH_MIRROR_START = 2;

// Main fog bell & ignition timings
export const BELL_TOLL_SEC = 3.4;
export const BELL_TILT_JAMMED = 0.22;
export const IGNITE_DURATION_SEC = 2.6;

export function aimYaw(from: Point, to: Point): number {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  return Math.atan2(-dx, -dz);
}

export function mirrorStepOffsetRad(step: number): number {
  const s = ((step % MIRROR_STEPS) + MIRROR_STEPS) % MIRROR_STEPS;
  return (s * Math.PI * 2) / MIRROR_STEPS; // 60 deg per detent (full 360 deg ring)
}

export const BASE_MIRROR_TARGET_YAW = aimYaw(BASE_MIRROR_POS, SHAFT_BASE_POINT);
export const SOUTH_MIRROR_TARGET_YAW = aimYaw(SOUTH_MIRROR_POS, NORTH_MIRROR_POS);
export const NORTH_MIRROR_TARGET_YAW = aimYaw(NORTH_MIRROR_POS, LANTERN_CENTER);

export interface BellTowerEvents {
  counterweightJustFreed: boolean;
  bellJustPlumbed: boolean;
  ignitionJustReady: boolean;
  lampJustLit: boolean;
}

export class BellTowerPuzzles {
  wellFlooded = false;
  wellWaterLevel = WELL_LOW_WATER;

  baseMirrorStep = BASE_MIRROR_START;
  southMirrorStep = SOUTH_MIRROR_START;
  northMirrorStep = NORTH_MIRROR_START;

  bellRung = false;
  bellTolling = false;
  bellElapsed = 0;
  /** 0 = jammed tilted on storm-catch, 1 = plumb vertical clearing light shaft */
  bellPlumbProgress = 0;
  /** 0 = dense fog cap on upper tower, 1 = fog parted by main bell shockwave */
  topFogClearProgress = 0;

  lampLit = false;
  lampProgress = 0;

  get targetWellWater(): number {
    return this.wellFlooded ? WELL_HIGH_WATER : WELL_LOW_WATER;
  }

  get hintStep() {
    if (this.lampLit) return 'lit';
    if (!this.counterweightFree) return this.wellFlooded ? 'flooding' : 'sluice';
    if (!this.baseMirrorAligned) return 'base';
    if (!this.southMirrorAligned) return 'south';
    if (!this.northMirrorAligned) return 'north';
    if (!this.bellRung) return 'winch';
    if (!this.ignitionReady) return 'toll';
    return 'ignition';
  }

  get wellTransitioning(): boolean {
    return Math.abs(this.wellWaterLevel - this.targetWellWater) > 0.025;
  }

  get counterweightFree(): boolean {
    return this.wellFlooded && !this.wellTransitioning;
  }

  get counterweightFloatRatio(): number {
    return THREE.MathUtils.clamp(
      (this.wellWaterLevel - WELL_LOW_WATER) / (WELL_HIGH_WATER - WELL_LOW_WATER),
      0,
      1,
    );
  }

  get baseMirrorAligned(): boolean {
    return this.baseMirrorStep === MIRROR_TARGET_STEP;
  }

  get southMirrorAligned(): boolean {
    return this.southMirrorStep === MIRROR_TARGET_STEP;
  }

  get northMirrorAligned(): boolean {
    return this.northMirrorStep === MIRROR_TARGET_STEP;
  }

  get baseMirrorYaw(): number {
    return BASE_MIRROR_TARGET_YAW + mirrorStepOffsetRad(this.baseMirrorStep);
  }

  get southMirrorYaw(): number {
    return SOUTH_MIRROR_TARGET_YAW + mirrorStepOffsetRad(this.southMirrorStep);
  }

  get northMirrorYaw(): number {
    return NORTH_MIRROR_TARGET_YAW + mirrorStepOffsetRad(this.northMirrorStep);
  }

  /** Level 1 beam enters shaft once counterweight is free and base mirror is aligned. */
  get baseBeamActive(): boolean {
    return this.counterweightFree && this.baseMirrorAligned;
  }

  /** Level 2 south mirror relays beam across bell chamber. */
  get southBeamActive(): boolean {
    return this.baseBeamActive && this.southMirrorAligned;
  }

  /** Level 2 north mirror relays beam toward upper shaft. */
  get northBeamActive(): boolean {
    return this.southBeamActive && this.northMirrorAligned;
  }

  get bellPlumbed(): boolean {
    return this.bellRung && this.bellPlumbProgress >= 0.85;
  }

  get bellTollProgress(): number {
    return this.bellTolling ? Math.min(1, this.bellElapsed / BELL_TOLL_SEC) : 0;
  }

  /** Full light relay reaches Level 3 Lantern Room ignition socket. */
  get ignitionReady(): boolean {
    return this.northBeamActive && this.bellPlumbed;
  }

  toggleWellSluice(): boolean {
    this.wellFlooded = !this.wellFlooded;
    return this.wellFlooded;
  }

  stepBaseMirror(delta: -1 | 1): number {
    this.baseMirrorStep = (this.baseMirrorStep + delta + MIRROR_STEPS) % MIRROR_STEPS;
    return this.baseMirrorStep;
  }

  stepSouthMirror(delta: -1 | 1): number {
    this.southMirrorStep = (this.southMirrorStep + delta + MIRROR_STEPS) % MIRROR_STEPS;
    return this.southMirrorStep;
  }

  stepNorthMirror(delta: -1 | 1): number {
    this.northMirrorStep = (this.northMirrorStep + delta + MIRROR_STEPS) % MIRROR_STEPS;
    return this.northMirrorStep;
  }

  resetBaseMirror(): void {
    this.baseMirrorStep = BASE_MIRROR_START;
  }

  resetSouthMirror(): void {
    this.southMirrorStep = SOUTH_MIRROR_START;
  }

  resetNorthMirror(): void {
    this.northMirrorStep = NORTH_MIRROR_START;
  }

  /** Pull the main fog bell winch rope; fails with false if Level 1 counterweight is still jammed. */
  pullBellWinch(): 'jammed' | 'busy' | 'rung' {
    if (!this.counterweightFree) return 'jammed';
    if (this.bellTolling) return 'busy';
    this.bellTolling = true;
    this.bellElapsed = 0;
    this.bellRung = true;
    return 'rung';
  }

  /** Pull the Level 3 lantern ignition lever. */
  pullIgnitionLever(): 'already_lit' | 'not_ready' | 'ignited' {
    if (this.lampLit) return 'already_lit';
    if (!this.ignitionReady) return 'not_ready';
    this.lampLit = true;
    return 'ignited';
  }

  finish(): void {
    this.wellFlooded = true;
    this.wellWaterLevel = WELL_HIGH_WATER;
    this.baseMirrorStep = MIRROR_TARGET_STEP;
    this.southMirrorStep = MIRROR_TARGET_STEP;
    this.northMirrorStep = MIRROR_TARGET_STEP;
    this.bellRung = true;
    this.bellTolling = false;
    this.bellElapsed = 0;
    this.bellPlumbProgress = 1;
    this.topFogClearProgress = 1;
    this.lampLit = true;
    this.lampProgress = 1;
  }

  fixedUpdate(dt: number): BellTowerEvents {
    let counterweightJustFreed = false;
    let bellJustPlumbed = false;
    let ignitionJustReady = false;
    let lampJustLit = false;

    const wasFree = this.counterweightFree;
    const wasPlumbed = this.bellPlumbed;
    const wasReady = this.ignitionReady;
    const wasLampDone = this.lampProgress >= 1;

    const target = this.targetWellWater;
    const diff = target - this.wellWaterLevel;
    const speed = Math.abs(WELL_HIGH_WATER - WELL_LOW_WATER) / WELL_FLOOD_SEC;
    if (Math.abs(diff) <= speed * dt) {
      this.wellWaterLevel = target;
    } else {
      this.wellWaterLevel += Math.sign(diff) * speed * dt;
    }
    if (!wasFree && this.counterweightFree) {
      counterweightJustFreed = true;
    }

    if (this.bellTolling) {
      this.bellElapsed += dt;
      if (this.bellElapsed >= BELL_TOLL_SEC) {
        this.bellTolling = false;
        this.bellElapsed = 0;
      }
    }

    if (this.bellRung) {
      if (this.bellPlumbProgress < 1) {
        this.bellPlumbProgress = Math.min(1, this.bellPlumbProgress + dt / 2.2);
      }
      if (this.topFogClearProgress < 1) {
        this.topFogClearProgress = Math.min(1, this.topFogClearProgress + dt / 2.8);
      }
    }

    if (!wasPlumbed && this.bellPlumbed) {
      bellJustPlumbed = true;
    }

    if (!wasReady && this.ignitionReady) {
      ignitionJustReady = true;
    }

    if (this.lampLit && this.lampProgress < 1) {
      this.lampProgress = Math.min(1, this.lampProgress + dt / IGNITE_DURATION_SEC);
      if (!wasLampDone && this.lampProgress >= 1) {
        lampJustLit = true;
      }
    }

    return {
      counterweightJustFreed,
      bellJustPlumbed,
      ignitionJustReady,
      lampJustLit,
    };
  }
}
