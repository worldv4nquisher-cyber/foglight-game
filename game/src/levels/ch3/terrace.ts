import * as THREE from 'three';
import type { Collider, PhysicsSystem } from '@/systems/PhysicsSystem';
import type { Point } from './layout';

export const TERRACE_SAFE: Point = [0, 11.0, -54.0];
export const ALCOVE_STAIR_TOP: Point = [12.0, 11.0, -60.4];
export const ALCOVE_SLUICE_POS: Point = [9.2, 11.0, -60.6];
export const EAST_BELL_POS: Point = [14.5, 11.0, -52.5];
export const WEST_BELL_POS: Point = [-13.5, 11.0, -59.5];
export const BASS_BELL_POS: Point = [12.0, 10.4, -73.0];
export const BASS_BELL_STAND: Point = [12.0, 6.0, -71.2];
export const WATCH_LOG_POS: Point = [-14.2, 11.9, -52.5];
export const STELE_CHART_POS: Point = [-15.8, 12.2, -48.0];
export const CHIME_CORD_POS: Point = [0, 11.0, -61.2];
export const CHASM_TARGET: Point = [0, 12.4, -70.5];
export const S2_BRIDGE_EXIT: Point = [0, 11.0, -78.0];
export const S1_RETURN_POS: Point = [0, 11.0, -46.8];

export const ALCOVE_HIGH_WATER = 8.95;
export const ALCOVE_LOW_WATER = 5.35;
export const ALCOVE_DRAIN_SEC = 3.5;

export const HOOD_STEPS = 6;
export const HOOD_TARGET_STEP = 0;
export const EAST_HOOD_START = 2;
export const WEST_HOOD_START = 4;

export const CHIME_DURATION_SEC = 2.6;
export const BRIDGE_REVEAL_SEC = 3.2;

export function aimYaw(from: Point, to: Point): number {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  return Math.atan2(-dx, -dz);
}

function stepOffsetRad(step: number): number {
  const s = ((step % HOOD_STEPS) + HOOD_STEPS) % HOOD_STEPS;
  return (s * Math.PI * 2) / HOOD_STEPS; // 60 deg per detent (full 360 deg ring)
}

export const EAST_TARGET_YAW = aimYaw(EAST_BELL_POS, CHASM_TARGET);
export const WEST_TARGET_YAW = aimYaw(WEST_BELL_POS, CHASM_TARGET);

export interface TerraceEvents {
  alcoveJustDrained: boolean;
  chimeMidHit: boolean;
  chimeBassHit: boolean;
  bridgeJustRevealed: boolean;
  bridgeJustWalkable: boolean;
}

export class TerracePuzzles {
  alcoveDrained = false;
  alcoveWaterLevel = ALCOVE_HIGH_WATER;
  eastHoodStep = EAST_HOOD_START;
  westHoodStep = WEST_HOOD_START;
  logRead = false;
  steleRead = false;

  chimeActive = false;
  chimeElapsed = 0;
  chimeWillSolve = false;
  private chimeMidFired = false;
  private chimeBassFired = false;

  bridgeRevealed = false;
  bridgeProgress = 0;

  get targetAlcoveWater(): number {
    return this.alcoveDrained ? ALCOVE_LOW_WATER : ALCOVE_HIGH_WATER;
  }

  get alcoveTransitioning(): boolean {
    return Math.abs(this.alcoveWaterLevel - this.targetAlcoveWater) > 0.03;
  }

  get bassBellFree(): boolean {
    return this.alcoveDrained && !this.alcoveTransitioning;
  }

  get eastAligned(): boolean {
    return this.eastHoodStep === HOOD_TARGET_STEP;
  }

  get westAligned(): boolean {
    return this.westHoodStep === HOOD_TARGET_STEP;
  }

  get allReady(): boolean {
    return this.bassBellFree && this.eastAligned && this.westAligned;
  }

  get eastHoodYaw(): number {
    return EAST_TARGET_YAW + stepOffsetRad(this.eastHoodStep);
  }

  get westHoodYaw(): number {
    return WEST_TARGET_YAW + stepOffsetRad(this.westHoodStep);
  }

  get chimeProgress(): number {
    return this.chimeActive ? Math.min(1, this.chimeElapsed / CHIME_DURATION_SEC) : 0;
  }

  get bridgeWalkable(): boolean {
    return this.bridgeRevealed && this.bridgeProgress >= 0.75;
  }

  toggleAlcoveDrain(): boolean {
    this.alcoveDrained = !this.alcoveDrained;
    return this.alcoveDrained;
  }

  stepEastHood(delta: -1 | 1): number {
    this.eastHoodStep = (this.eastHoodStep + delta + HOOD_STEPS) % HOOD_STEPS;
    return this.eastHoodStep;
  }

  stepWestHood(delta: -1 | 1): number {
    this.westHoodStep = (this.westHoodStep + delta + HOOD_STEPS) % HOOD_STEPS;
    return this.westHoodStep;
  }

  resetEastHood(): void {
    this.eastHoodStep = EAST_HOOD_START;
  }

  resetWestHood(): void {
    this.westHoodStep = WEST_HOOD_START;
  }

  pullChimeCord(): boolean {
    if (this.chimeActive) return false;
    this.chimeActive = true;
    this.chimeElapsed = 0;
    this.chimeMidFired = false;
    this.chimeBassFired = false;
    this.chimeWillSolve = this.allReady && !this.bridgeRevealed;
    return true;
  }

  finish(): void {
    this.alcoveDrained = true;
    this.alcoveWaterLevel = ALCOVE_LOW_WATER;
    this.eastHoodStep = HOOD_TARGET_STEP;
    this.westHoodStep = HOOD_TARGET_STEP;
    this.bridgeRevealed = true;
    this.bridgeProgress = 1;
    this.chimeActive = false;
    this.chimeElapsed = 0;
  }

  inAlcove(pos: THREE.Vector3): boolean {
    return pos.x > 9.4 && pos.x < 14.6 && pos.z < -69.3 && pos.z > -74.7;
  }

  isColdAlcoveWater(pos: THREE.Vector3): boolean {
    return this.inAlcove(pos) && pos.y < this.alcoveWaterLevel - 0.55;
  }

  fixedUpdate(dt: number): TerraceEvents {
    let alcoveJustDrained = false;
    let chimeMidHit = false;
    let chimeBassHit = false;
    let bridgeJustRevealed = false;
    let bridgeJustWalkable = false;

    const wasFree = this.bassBellFree;
    const target = this.targetAlcoveWater;
    const diff = target - this.alcoveWaterLevel;
    const speed = Math.abs(ALCOVE_HIGH_WATER - ALCOVE_LOW_WATER) / ALCOVE_DRAIN_SEC;
    if (Math.abs(diff) <= speed * dt) {
      this.alcoveWaterLevel = target;
    } else {
      this.alcoveWaterLevel += Math.sign(diff) * speed * dt;
    }
    if (!wasFree && this.bassBellFree) {
      alcoveJustDrained = true;
    }

    if (this.chimeActive) {
      this.chimeElapsed += dt;
      if (!this.chimeMidFired && this.chimeElapsed >= 0.42) {
        this.chimeMidFired = true;
        chimeMidHit = true;
      }
      if (!this.chimeBassFired && this.chimeElapsed >= 0.88) {
        this.chimeBassFired = true;
        chimeBassHit = true;
      }
      if (this.chimeElapsed >= CHIME_DURATION_SEC) {
        this.chimeActive = false;
        this.chimeElapsed = 0;
        if (this.chimeWillSolve && !this.bridgeRevealed) {
          this.bridgeRevealed = true;
          bridgeJustRevealed = true;
        }
      }
    }

    const wasWalkable = this.bridgeWalkable;
    if (this.bridgeRevealed && this.bridgeProgress < 1) {
      this.bridgeProgress = Math.min(1, this.bridgeProgress + dt / BRIDGE_REVEAL_SEC);
      if (!wasWalkable && this.bridgeWalkable) {
        bridgeJustWalkable = true;
      }
    }

    return {
      alcoveJustDrained,
      chimeMidHit,
      chimeBassHit,
      bridgeJustRevealed,
      bridgeJustWalkable,
    };
  }
}

export interface TerraceColliders {
  readonly abutmentStop: Collider;
  readonly headlandStop: Collider;
  readonly spectralBridgeDeck: Collider;
  sync(puzzles: TerracePuzzles): void;
}

function boxCollider(physics: PhysicsSystem, center: Point, size: Point): Collider {
  const half = [size[0] / 2, size[1] / 2, size[2] / 2] as const;
  return physics.addBox(new THREE.Box3(
    new THREE.Vector3(center[0] - half[0], center[1] - half[1], center[2] - half[2]),
    new THREE.Vector3(center[0] + half[0], center[1] + half[1], center[2] + half[2]),
  ));
}

export function addTerraceColliders(physics: PhysicsSystem): TerraceColliders {
  // Alcove sluice pedestal collider on terrace edge
  boxCollider(physics, [ALCOVE_SLUICE_POS[0], ALCOVE_SLUICE_POS[1] + 0.55, ALCOVE_SLUICE_POS[2]], [1.0, 1.1, 1.0]);

  // Safety bars closing the chasm ends until the spectral bridge materializes
  const abutmentStop = boxCollider(physics, [0, 11.55, -64.4], [4.8, 1.2, 0.24]);
  const headlandStop = boxCollider(physics, [0, 11.55, -77.0], [6.2, 1.2, 0.24]);

  // Walkable spectral bridge deck + side guardrails spanning z = -64.0..-77.4 at y = 11.0
  const spectralBridgeDeck = boxCollider(physics, [0, 10.82, -70.7], [4.4, 0.36, 13.6]);
  const bridgeRailWest = boxCollider(physics, [-2.15, 11.55, -70.7], [0.2, 1.1, 13.6]);
  const bridgeRailEast = boxCollider(physics, [2.15, 11.55, -70.7], [0.2, 1.1, 13.6]);

  const sync = (p: TerracePuzzles): void => {
    const walkable = p.bridgeWalkable;
    abutmentStop.enabled = !walkable;
    headlandStop.enabled = !walkable;
    spectralBridgeDeck.enabled = walkable;
    bridgeRailWest.enabled = walkable;
    bridgeRailEast.enabled = walkable;
  };

  return { abutmentStop, headlandStop, spectralBridgeDeck, sync };
}
