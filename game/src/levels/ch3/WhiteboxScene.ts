import * as THREE from 'three';
import type { Game } from '@/core/Game';
import { disposeObject3D } from '@/core/dispose';
import { createPlayer, type PlayerRig } from '@/entities/createPlayer';
import { EntityManager } from '@/entities/EntityManager';
import { TraversalLink } from '@/entities/components/TraversalLink';
import { BaseScene } from '@/scenes/BaseScene';
import { CameraFollowSystem } from '@/systems/CameraFollowSystem';
import { PhysicsSystem } from '@/systems/PhysicsSystem';
import { v } from '@/levels/ch2/geometry';
import { buildChapelIsland } from './chapel';
import { BRIDGE_FROM, BRIDGE_TO, STAGES, TOWER_CENTER, VIEWS, type Point, type Stage } from './layout';
import { NavePuzzles } from './nave';
import { NaveScene } from './NaveScene';
import { TerracePuzzles } from './terrace';
import { TerraceScene } from './TerraceScene';

const LABELS: Record<Stage, ReadonlyArray<readonly [string, Point, number]>> = {
  s1: [
    ['三档潮汐闸 · 占位', [8.4, 4.8, 4.2], 4.2],
    ['浮驳载镜 · 占位', [0, 3.8, -7.5], 4.0],
    ['断缆与「苇」字木匣 · 占位', [-9.8, 2.6, -10.8], 4.8],
    ['光感防浪闸门 · 占位', [0, 11.4, -25.2], 4.6],
  ],
  s2: [
    ['沈婆婆值班石室 · 日志占位', [-13.2, 16.0, -52.5], 5.2],
    ['高音铜钟 + 传声罩 · 占位', [14.5, 16.4, -52.5], 5.0],
    ['中音铜钟 + 传声罩 · 占位', [-13.5, 16.8, -59.5], 5.0],
    ['低音大钟 · 潮汐调音占位', [12.0, 12.6, -73.0], 5.0],
    ['望海亭断桥 · 雾中显形占位', [0, 16.2, -62.5], 5.2],
  ],
  s3: [
    ['潮汐配重井 · 占位', [TOWER_CENTER.x, 14.2, TOWER_CENTER.z], 4.2],
    ['镂空巨钟室 · 主雾钟占位', [TOWER_CENTER.x, 27.6, TOWER_CENTER.z + 6.8], 5.2],
    ['主灯与点火口 · 占位', [TOWER_CENTER.x - 0.6, 36.2, TOWER_CENTER.z], 4.4],
  ],
};

function sign(text: string, position: Point, width: number): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#202c33';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#a9bbbc';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  ctx.fillStyle = '#f1e8d5';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 22);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false }));
  sprite.position.copy(v(position));
  sprite.scale.set(width, width * 0.1875, 1);
  return sprite;
}

function nameFor(stage: Stage): string {
  return `ch3-whitebox-${stage}`;
}

class WhiteboxScene extends BaseScene {
  readonly name: string;
  private readonly physics = new PhysicsSystem();
  private readonly entities = new EntityManager(this.scene);
  private readonly follow: CameraFollowSystem;
  private readonly rig: PlayerRig;
  private readonly shot;
  private leaving = false;

  constructor(
    game: Game,
    private stage: Stage,
    view: string | null,
    private readonly spawnOverride?: Point,
    private readonly onBridgeReturn?: () => void,
  ) {
    super(game);
    this.name = nameFor(stage);
    this.shot = view ? VIEWS[stage][view] : undefined;
    const spawn = v(spawnOverride ?? STAGES[stage].spawn);
    this.follow = new CameraFollowSystem(this.camera, game.input, {
      physics: this.physics,
      events: game.events,
    });
    this.rig = createPlayer(game, this.physics, spawn.clone().add(new THREE.Vector3(0, 0.1, 0)), () => this.follow.yaw);
    this.follow.target = this.rig.entity.object3D;
    const heading = v(STAGES[stage].look).sub(spawn);
    this.follow.yaw = Math.atan2(-heading.x, -heading.z);
    this.follow.pitch = Math.atan2(heading.y - 1.35, Math.hypot(heading.x, heading.z));
    this.cleanups.push(() => this.follow.dispose());
  }

  override enter(): void {
    this.scene.background = new THREE.Color(0x9fb0b8);
    this.scene.fog = new THREE.Fog(0x9fb0b8, 38, 240);
    this.scene.add(new THREE.HemisphereLight(0xd7e3ea, 0x676f73, 2.0));
    const sky = new THREE.DirectionalLight(0xe5ecef, 2.0);
    sky.position.set(16, 32, 18);
    this.scene.add(sky);
    this.scene.add(buildChapelIsland(this.physics));
    this.entities.add(this.rig.entity);
    if (this.shot) this.rig.visual.visible = false;
    for (const [text, p, width] of LABELS[this.stage]) this.scene.add(sign(text, p, width));
    this.physics.killY = -1.4;
    this.physics.onFallOut = () => void this.rig.controller.teleportTo(v(this.spawnOverride ?? STAGES[this.stage].spawn));
    if (this.stage === 's3' && !this.onBridgeReturn) {
      for (const [start, end] of [[BRIDGE_FROM, BRIDGE_TO], [BRIDGE_TO, BRIDGE_FROM]] as const) {
        this.rig.controller.links.push(new TraversalLink({
          start: v(start), end: v(end), radius: 1.8, walkInto: false, prompt: 'E　雾桥跨越（白盒）',
        }));
      }
    }
    this.game.ui.hud.show();
    this.game.ui.hud.setLocation(`沉钟屿白盒 · ${STAGES[this.stage].title}`);
    this.follow.snap();
    this.positionCamera(0);
  }

  override fixedUpdate(dt: number): void {
    if (this.shot || this.leaving) return;
    const stage = STAGES[this.stage];
    const atExit = stage.exit !== undefined && this.rig.body.position.distanceTo(v(stage.exit)) < 2.0;
    const atBridgeReturn = this.onBridgeReturn !== undefined
      && this.rig.body.position.distanceTo(v(BRIDGE_TO)) < 2.2;
    this.game.ui.hud.setPrompt(
      atExit && stage.next
        ? `E\u3000前往${STAGES[stage.next].title}`
        : atBridgeReturn
          ? `E\u3000返回${STAGES.s2.title}`
          : this.rig.controller.nearLink?.prompt ?? null,
    );
    if (atExit && stage.next && this.game.input.consumePressed('interact')) {
      this.leaving = true;
      void this.game.scenes.change(nameFor(stage.next));
      return;
    }
    if (atBridgeReturn && this.onBridgeReturn && this.game.input.consumePressed('interact')) {
      this.leaving = true;
      this.onBridgeReturn();
      return;
    }
    this.entities.fixedUpdate(dt);
    this.physics.step(dt);
    this.rig.body.afterPhysics();
  }

  override update(dt: number, alpha: number): void {
    this.entities.update(dt, alpha);
    this.positionCamera(dt);
  }

  override exit(): void {
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.hide();
    this.game.ui.fade.set(0);
    for (const root of this.entities.clear()) disposeObject3D(root);
    this.physics.clear();
  }

  private positionCamera(dt: number): void {
    if (!this.shot) {
      this.follow.update(dt);
      return;
    }
    this.camera.position.copy(v(this.shot[0]));
    this.camera.lookAt(v(this.shot[1]));
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
  }
}

export async function openWhitebox(game: Game, stage: Stage, view: string | null): Promise<void> {
  const nave = new NavePuzzles();
  const terrace = new TerracePuzzles();
  if (stage !== 's1') nave.finish();
  if (stage === 's3') terrace.finish();
  let s3FromBridge = false;
  const travel = (next: Stage): void => {
    if (next === 's3') s3FromBridge = true;
    void game.scenes.change(nameFor(next));
  };
  game.scenes
    .register(nameFor('s1'), (g) => new NaveScene(g, stage === 's1' ? view : null, nave, travel, nameFor('s1')))
    .register(nameFor('s2'), (g) => new TerraceScene(g, stage === 's2' ? view : null, terrace, travel, nameFor('s2')))
    .register(nameFor('s3'), (g) =>
      new WhiteboxScene(
        g,
        's3',
        stage === 's3' ? view : null,
        s3FromBridge ? BRIDGE_TO : undefined,
        s3FromBridge ? () => travel('s2') : undefined,
      ));
  await game.scenes.change(nameFor(stage));
}
