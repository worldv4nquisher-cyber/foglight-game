import { MathUtils, type Vector3 } from 'three';
import type { Point } from '@/levels/ch2/layout';

export type { Point };
export type Stage = 's1' | 's2' | 's3';

export interface StageConfig {
  readonly title: string;
  readonly spawn: Point;
  readonly look: Point;
  readonly exit?: Point;
  readonly next?: Stage;
}

export const STAGES: Record<Stage, StageConfig> = {
  s1: {
    title: '沉廊泊口',
    spawn: [9.5, 2.0, 6.2],
    look: [5.5, 5.0, -18],
    exit: [0, 11.0, -46.8],
    next: 's2',
  },
  s2: {
    title: '听钟坪与沉碑廊',
    spawn: [0, 11.0, -47.5],
    look: [0, 16, -78],
    exit: [0, 11.0, -63.0],
    next: 's3',
  },
  s3: {
    title: '沉钟灯塔',
    spawn: [0, 11.0, -61.8],
    look: [0, 24, -92],
  },
};

export const BRIDGE_FROM: Point = [0, 11.0, -63.2];
export const BRIDGE_TO: Point = [0, 11.0, -78.2];

export const TOWER_CENTER = { x: 0, baseY: 11.0, z: -92.0 } as const;

export function cloisterCameraWeight({ x, y, z }: Vector3): number {
  const s = MathUtils.smoothstep;
  const spur = s(x, 1.4, 1.65) * s(z, -13.5, -13.2) * (1 - s(z, -10.8, -10.5));
  return Math.max(spur, s(x, 7.1, 7.55)) * (1 - s(x, 12.35, 12.7)) *
    s(z, -28.5, -27.5) * (1 - s(z, 10.5, 11.5)) *
    s(y, 1.6, 1.95) * (1 - s(y, 2.15, 2.65));
}

export const VIEWS: Record<Stage, Record<string, readonly [eye: Point, target: Point]>> = {
  s1: {
    overview: [[38, 48, 48], [-2, 10, -28]],
    nave: [[9.5, 5.2, 10.5], [-1, 6.0, -24]],
    sluice: [[11.0, 5.8, 12.0], [1.5, 2.2, -7.0]],
  },
  s2: {
    overview: [[44, 52, -16], [-2, 15, -68]],
    terrace: [[-8, 16.5, -43], [2, 13, -64]],
    bells: [[22, 19, -46], [4, 10, -61]],
  },
  s3: {
    overview: [[38, 56, -42], [0, 22, -92]],
    bellchamber: [[17, 25.5, -75], [0, 23.5, -92]],
    lantern: [[13, 37.5, -79], [0, 32.5, -92]],
  },
};
