import { MathUtils } from 'three';
import { EventBus } from '@/core/EventBus';
import type { Game } from '@/core/Game';
import type { LevelId } from '@/scenes/levels';
import { bindSfxFallback } from '@/systems/tide/tideScene';
import { S1 } from '@/levels/s1/layout';
import { toLocal } from '@/levels/s3/layout';
import { S2 } from '@/levels/s2/layout';
import { ALCOVE_HIGH_WATER, ALCOVE_LOW_WATER } from '@/levels/ch3/terrace';

export interface AmbienceCtx {
  indoor: boolean;
  pos: { x: number; y: number; z: number };
  water?: number;
  cinematic?: boolean;
}
export interface AmbienceOneShot {
  id: string;
  /** 间隔（s，均匀随机） */
  min: number;
  max: number;
  /** 不满足时不响（计时继续，满足后到点就响） */
  when?: (c: AmbienceCtx) => boolean;
}
export interface AmbienceSpec {
  /** 当前应在响的环境循环（按区域：室内 / 室外 / 塔底） */
  mix: (c: AmbienceCtx) => Record<string, number>;
  oneShots: readonly AmbienceOneShot[];
}

/** 区域切换交叉淡化（s） */
export const AMBIENCE_XFADE_SEC = 1;
const outdoor = (c: AmbienceCtx): boolean => !c.indoor;
const { smoothstep, lerp } = MathUtils;
const horn = { id: 'amb-foghorn-far', min: 40, max: 90, when: outdoor };
const bird = { id: 'amb-seabird-far', min: 60, max: 150, when: outdoor };
/** S2 二层、离西窗 < 2 m：雨打窗玻璃叠在屋顶雨上 */
export const S2_GLASS_M = 2;
/** S3 塔底（局部 y < 5 m，一层 / 楼梯下段）听得到塔内积水 */
export const S3_WATER_MAX_Y = 5;

/** 环境素材单轨约 −24 LUFS，按听点分配前后景，不让多轨雨声盖住操作。 */
export const AMBIENCE: Readonly<Record<LevelId, AmbienceSpec>> = {
  s1: {
    mix: ({ pos }) => {
      const inland = smoothstep(pos.z, 5, 20);
      return {
        'amb-waves-near': lerp(0.79, 0.32, inland),
        'amb-rain-light': 0.39,
        'amb-wind-soft': lerp(0.27, 0.62, inland),
      };
    },
    oneShots: [
      { id: 'amb-pier-creak', min: 8, max: 20, when: ({ pos }) =>
        Math.hypot(pos.x - S1.pier.mid[0], pos.z - S1.pier.mid[1]) < S1.pier.length * 0.7 },
      horn, bird,
    ],
  },
  s2: {
    mix: ({ indoor, pos: { x, y, z } }): Record<string, number> => {
      if (!indoor) {
        const h = S2.house;
        const open = smoothstep(Math.hypot(Math.max(h.x0 - x, x - h.x1, 0), Math.max(h.z0 - z, z - h.z1, 0)), 0, 6);
        return {
          'amb-rain-light': 0.4, 'amb-eaves-drip': lerp(0.6, 0.02, open),
          'amb-waves-far': 0.44, 'amb-wind-soft': lerp(0.2, 0.52, open),
        };
      }
      const upstairs = smoothstep(y, S2.cellar.floorY, S2.house.upperFloorY);
      const [wx, , wz] = S2.points.westWindowInteract;
      const distance = Math.hypot(x - wx, z - wz);
      return {
        'amb-rain-on-roof': lerp(0.16, 0.68, upstairs),
        'amb-room-clock': lerp(0.08, 0.44, upstairs),
        ...(y > S2.house.upperFloorY - 0.5 && distance < S2_GLASS_M
          ? { 'amb-rain-on-glass': 0.54 * (1 - smoothstep(distance, 0.4, S2_GLASS_M)) } : {}),
      };
    },
    oneShots: [horn, bird],
  },
  s3: {
    mix: ({ indoor, pos }): Record<string, number> => {
      if (!indoor) return { 'amb-waves-crash': 0.58, 'amb-rain-heavy': 0.47, 'amb-wind-soft': 0.3 };
      const y = toLocal(pos).y;
      return {
        'amb-wind-tower': lerp(0.38, 0.76, smoothstep(y, 1, 22)),
        ...(y < S3_WATER_MAX_Y ? { 'amb-water-in-tower': 0.65 * (1 - smoothstep(y, 1, S3_WATER_MAX_Y)) } : {}),
      };
    },
    oneShots: [bird],
  },
  'ch2-s1': {
    mix: ({ pos, water = 0 }) => ({
      'amb-waves-near': lerp(0.68, 0.21, smoothstep(pos.y - water, 0.5, 7)),
      'amb-rain-light': 0.36,
      'amb-wind-soft': lerp(0.23, 0.48, smoothstep(pos.y, 2, 11)),
    }),
    oneShots: [horn, bird, { id: 'amb-pier-creak', min: 12, max: 31, when: ({ pos }) => pos.y < 3 }],
  },
  'ch2-s2': {
    mix: ({ pos }) => {
      const high = smoothstep(pos.y, 11, 39);
      return { 'amb-waves-far': lerp(0.57, 0.23, high), 'amb-wind-soft': lerp(0.28, 0.7, high) };
    },
    oneShots: [bird],
  },
  'ch2-s3': {
    mix: ({ pos }) => {
      const shelter = 1 - smoothstep(Math.hypot(pos.x + 4, pos.z - 35), 3, 7);
      return {
        'amb-wind-soft': lerp(0.64, 0.14, shelter),
        'amb-waves-crash': lerp(0.43, 0.12, shelter),
        'amb-wind-tower': 0.56 * shelter,
      };
    },
    oneShots: [bird],
  },
  'ch3-s1': {
    mix: ({ pos, water = 0 }) => {
      const enclosed = smoothstep(-pos.z, 0, 9) * (1 - smoothstep(-pos.z, 27, 36));
      return {
        'amb-waves-near': lerp(0.52, 0.16, enclosed),
        'amb-wind-soft': lerp(0.45, 0.17, enclosed),
        'amb-water-in-tower': enclosed * lerp(0.7, 0.32, smoothstep(pos.y - water, 0, 2)),
      };
    },
    oneShots: [],
  },
  'ch3-s2': {
    mix: ({ pos, water = ALCOVE_HIGH_WATER }) => {
      const exposed = smoothstep(pos.y, 6, 11);
      return {
        'amb-waves-near': lerp(0.53, 0.29, exposed),
        'amb-wind-soft': lerp(0.14, 0.66, exposed),
        'amb-water-in-tower': (1 - exposed) * lerp(0.16, 0.52, smoothstep(water, ALCOVE_LOW_WATER, ALCOVE_HIGH_WATER)),
      };
    },
    oneShots: [horn],
  },
  'ch3-s3': {
    mix: ({ pos, water = 10.2 }) => {
      const inside = smoothstep(-pos.z, 80, 87);
      const high = smoothstep(pos.y, 21, 31);
      return {
        'amb-wind-soft': lerp(0.59, 0.11 + 0.33 * high, inside),
        'amb-waves-crash': lerp(0.45, 0.1, inside),
        'amb-water-in-tower': inside * 0.62 * (1 - smoothstep(pos.y - water, 0, 7)),
        'amb-wind-tower': inside * lerp(0.51, 0.32, high),
      };
    },
    oneShots: [],
  },
};

/**
 * 环境音：进入场景按区域起循环（默认淡入 0.5 s），进出室内 / 塔底按 AMBIENCE_XFADE_SEC 交叉淡化；
 * 单发按间隔随机（首次也随机，不一进场就响）。离开场景由 Game 的 stopAllLoops 收尾；stop() 给场景内提前停用。
 */
export class Ambience {
  readonly playing = new Map<string, number>();
  private readonly timers: number[];
  private started = false;
  private readonly events: EventBus;
  private readonly spec: AmbienceSpec;
  private readonly rng: () => number;
  private readonly cinematic?: () => boolean;

  constructor(events: EventBus, spec: AmbienceSpec, options: { rng?: () => number; cinematic?: () => boolean } = {}) {
    this.events = events;
    this.spec = spec;
    this.rng = options.rng ?? Math.random;
    this.cinematic = options.cinematic;
    this.timers = spec.oneShots.map((o) => this.interval(o));
  }

  private interval(o: AmbienceOneShot): number {
    return o.min + (o.max - o.min) * this.rng();
  }

  /** 后两章不继承 LevelScene，独立事件域防止重复订阅全局音效。 */
  static forScene(game: Game, name: LevelId): Ambience {
    const events = new EventBus();
    bindSfxFallback(events, game.audio, (id) => game.assets.getAudio(id));
    return new Ambience(events, AMBIENCE[name]);
  }

  play(id: string, volume = 0.7, rate = 1, pan = 0): void {
    this.events.emit('sfx:play', { id, volume, rate, pan, optional: true });
  }

  initialMix(c: AmbienceCtx): [string, number][] {
    return Object.entries(this.spec.mix(c));
  }

  startLoop(id: string, volume: number): void {
    if (!volume || this.playing.has(id)) return;
    const fadeIn = id.startsWith('amb-') ? AMBIENCE_XFADE_SEC : 0.18;
    this.events.emit('sfx:loop', this.started ? { id, volume, fadeIn } : { id, volume });
    this.playing.set(id, volume);
  }

  update(dt: number, c: AmbienceCtx, machinery: Record<string, number> = {}): void {
    const want = this.spec.mix(c);
    const cinematic = c.cinematic ?? this.cinematic?.();
    if (cinematic) for (const id in want) want[id] = want[id]! * 0.48;
    Object.assign(want, machinery);
    for (const id of this.playing.keys()) {
      if (want[id]) continue;
      this.playing.delete(id);
      this.events.emit('sfx:loopStop', { id, fadeOut: id.startsWith('amb-') ? AMBIENCE_XFADE_SEC : 0.25 });
    }
    for (const [id, volume] of Object.entries(want)) {
      if (!volume) continue;
      const prev = this.playing.get(id);
      if (prev === undefined) this.startLoop(id, volume);
      else if (Math.abs(prev - volume) >= 0.01) {
        this.events.emit('sfx:level', { id, volume });
        this.playing.set(id, volume);
      }
    }
    this.started = true;
    if (cinematic) return;
    this.spec.oneShots.forEach((o, i) => {
      this.timers[i] = (this.timers[i] ?? 0) - dt;
      if ((this.timers[i] ?? 0) > 0 || (o.when && !o.when(c))) return;
      this.timers[i] = this.interval(o);
      this.play(o.id, 0.82, 1, (this.rng() - 0.5) * 0.8);
    });
  }

  stop(fadeOut = AMBIENCE_XFADE_SEC): void {
    for (const id of this.playing.keys()) this.events.emit('sfx:loopStop', { id, fadeOut });
    this.playing.clear();
  }
}
