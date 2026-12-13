import type { Vector3 } from 'three';
import { gameplay } from '@/config/gameplay';
import type { Game } from '@/core/Game';
import { Component } from '@/entities/Component';
import type { PlayerRig } from '@/entities/createPlayer';
import { xiSpec } from '@/entities/xi/clips';
import type { LevelId } from '@/scenes/levels';
import type { Collider } from '@/systems/PhysicsSystem';
import { FootstepRooms, type StepRoom } from './footstepRooms';
import { SfxBank, STEP_SURFACES, type StepSurface } from './sfxBank';

export const STEP_M = { walk: (xiSpec('xi-walk').strideM ?? 1.28) / 2, jog: (xiSpec('xi-jog').strideM ?? 1.92) / 2 };

interface Surfaces {
  outdoor: StepSurface;
  indoor: StepSurface;
}

const stone = { outdoor: 'stone', indoor: 'stone' } as const;
const timber = { outdoor: 'wood', indoor: 'wood' } as const;
export const SCENE_SURFACES: Record<LevelId, Surfaces> = {
  s1: { outdoor: 'sand', indoor: 'wood' },
  s2: { outdoor: 'stone', indoor: 'indoor' },
  s3: stone,
  'ch2-s1': timber,
  'ch2-s2': timber,
  'ch2-s3': stone,
  'ch3-s1': stone,
  'ch3-s2': stone,
  'ch3-s3': stone,
};

export function surfaceOf(name: string | null | undefined, indoor: boolean, scene: Surfaces): StepSurface {
  const n = (name ?? '').toLowerCase();
  const tag = /-surface-([a-z]+)/.exec(n)?.[1];
  if (tag && (STEP_SURFACES as readonly string[]).includes(tag)) return tag as StepSurface;
  if (/s3-bridge|s2-cellar-(floor|step|landing)|ledge|kerb|plateau|far-landing/.test(n)) return 'stone';
  if (/s2-(floor[12]|stair-)/.test(n)) return 'indoor';
  if (/pier|deck|raft|plank|boat|barge|wood|bed|crate|shed/.test(n)) return 'wood';
  if (indoor) return scene.indoor;
  if (/sandbar|seafloor|puddle|wet|tide-ramp/.test(n)) return 'wet';
  if (/sand|beach|shore|dune/.test(n)) return 'sand';
  if (/rock|reef|ridge|stone|step|stair|spiral|tower|platform|slope|pad|quay|cliff/.test(n)) return 'stone';
  return scene.outdoor;
}

interface Footing {
  room?: StepRoom;
  surface?: StepSurface;
  waterLevel?: number;
  damp?: boolean;
}

/** 挂在 XiAnimator 后，声音与本帧显示的姿势同步。缺少动画才按距离计步。 */
export class Footsteps extends Component {
  private readonly bank: SfxBank;
  private readonly rooms = new FootstepRooms();
  private readonly game: Game;
  private readonly rig: PlayerRig;
  private readonly surfaces: Surfaces;
  private readonly footing: (pos: Vector3, ground: Collider) => Footing;
  private progress = 0.5;
  private nextFoot: 'left' | 'right' = 'right';
  private cooldown = 0;
  private impact = 0;

  constructor(game: Game, rig: PlayerRig, level: LevelId, footing: (pos: Vector3, ground: Collider) => Footing = () => ({})) {
    super();
    this.game = game;
    this.rig = rig;
    this.bank = new SfxBank((key) => game.assets.getAudio(key));
    this.surfaces = SCENE_SURFACES[level];
    this.footing = footing;
  }

  override fixedUpdate(): void {
    // 低帧率时一次渲染前可能有多个物理步，保留其间的落地冲击。
    const b = this.rig.body.body;
    if (b.justLanded && b.impactSpeed > 4) this.impact = b.impactSpeed;
  }

  override update(dt: number): void {
    const { controller, animator, body } = this.rig;
    const b = body.body;
    const impact = this.impact;
    this.impact = 0;
    this.cooldown -= dt;
    if (!b.enabled || !b.onGround || !b.ground || controller.busy || controller.locked || animator?.posing ||
        animator?.looping || animator?.turning || this.game.flow.transitioning || !this.rig.visual.visible) {
      this.progress = 0.5;
      return;
    }

    // 不把随船漂移、顶墙或被碰撞推出当成走路。
    const speed = Math.min(Math.hypot(b.actualVelocity.x, b.actualVelocity.z), Math.hypot(b.velocity.x, b.velocity.z));
    const { walkSpeed, runSpeed } = gameplay.player;
    const jog = Math.max(0, Math.min(1, (speed - walkSpeed) / (runSpeed - walkSpeed)));
    const stairs = controller.stairs.speed !== null;
    let foot = animator?.footContact;
    if (!impact) {
      if (speed < 0.1) {
        this.progress = 0.5;
        return;
      }
      if (foot === undefined) {
        const stride = stairs ? 0.26 : STEP_M.walk + (STEP_M.jog - STEP_M.walk) * jog;
        this.progress += speed * dt / stride;
        if (this.progress < 1 - 1e-8) return;
        this.progress = Math.max(0, this.progress - 1);
        foot = this.nextFoot;
      }
      if (!foot || this.cooldown > 0) return;
      this.nextFoot = foot === 'left' ? 'right' : 'left';
    }
    this.cooldown = 0.13;

    const { room, surface, waterLevel, damp } = this.footing(b.position, b.ground);
    const material = surface ?? surfaceOf(b.ground.name, !!room, this.surfaces);
    const depth = (waterLevel ?? -Infinity) - b.position.y;
    const splash = material === 'wet' ? 0 : depth > 0 ? Math.min(0.82, 0.25 + depth * 3) : damp ? 0.18 : 0;
    const side = impact ? 0 : foot === 'left' ? -1 : 1;
    const force = impact ? 0.72 : (stairs ? 0.5 : 0.44 + 0.1 * Math.min(1, speed / walkSpeed) + 0.15 * jog);
    const rate = (impact ? 0.91 : 0.98 + 0.06 * jog) + side * 0.012 + (Math.random() - 0.5) * 0.035;
    const volume = force * (0.96 + Math.random() * 0.08);
    const play = (kind: StepSurface, amount: number) => {
      const sound = this.bank.resolve(`sfx-step-${kind}`);
      if (!sound) return;
      this.game.audio.playBuffer(sound.buffer, sound.volume * volume * amount, rate,
        (ctx, input, bus) => this.rooms.connect(ctx, input, bus, side * 0.09, kind, room));
    };
    play(material, 1 - splash * 0.75);
    if (splash > 0) play('wet', splash);
  }

  override onDetach(): void {
    this.rooms.dispose();
  }
}
