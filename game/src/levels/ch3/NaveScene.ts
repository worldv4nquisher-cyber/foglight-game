import * as THREE from 'three';
import type { Game } from '@/core/Game';
import { Ambience, type AmbienceCtx } from '@/levels/ambience';
import { playFoley } from '@/systems/audio/foley';
import { t } from '@/content/text';
import { ATMOSPHERE_PRESETS } from '@/config/atmosphere';
import { disposeObject3D } from '@/core/dispose';
import { createPlayer, type PlayerRig } from '@/entities/createPlayer';
import { EntityManager } from '@/entities/EntityManager';
import { Footsteps } from '@/systems/audio/footsteps';
import { BaseScene } from '@/scenes/BaseScene';
import { OcclusionCutaway } from '@/render/occlusionCutaway';
import { CameraFollowSystem } from '@/systems/CameraFollowSystem';
import { PhysicsSystem } from '@/systems/PhysicsSystem';
import { bindChapterMusic } from '@/systems/audio/music';
import { SkyDome, SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { v } from '@/levels/ch2/geometry';
import { buildChapelIsland, CLOISTER_PIERS } from './chapel';
import { cloisterCameraWeight, STAGES, VIEWS, type Point, type Stage } from './layout';
import {
  addNaveColliders,
  CLOISTER_SAFE,
  CLUE_POS,
  GATE_POS,
  type NavePuzzles,
  SLUICE_CONTROL,
  TIDE_TIERS,
  type NaveColliders,
  type TideTier,
} from './nave';
import { NAVE_ART_ENTRIES, NaveArt } from './naveArt';

export type Ch3Travel = (stage: Stage) => void;

type Mechanism = 'sluice' | 'mirror';

const TIDE_LABELS: Record<TideTier, string> = {
  low: '低潮',
  mid: '中潮',
  high: '高潮',
};

const CAMERAS: Record<Mechanism, readonly [eye: Point, target: Point]> = {
  // Frames the sluice wheel, sunken nave, tide marks, and floating barge across the water
  sluice: [[10.8, 5.2, 6.8], [0.0, 2.2, -9.5]],
  // Frames behind the copper mirror looking straight toward the north high-arch portal lens
  mirror: [[0.0, 4.4, -8.2], [0.0, 6.2, -25.2]],
};

export class NaveScene extends BaseScene {
  readonly name: string;
  override savePoint: { chapterId: string; sceneId: string; chapterComplete?: boolean } | null;
  override usePostFX = true;
  override atmosphere = {
    ...ATMOSPHERE_PRESETS['overcast-after-rain'],
    rain: { ...ATMOSPHERE_PRESETS['overcast-after-rain'].rain, enabled: false },
  };
  private readonly physics = new PhysicsSystem();
  private readonly entities = new EntityManager(this.scene);
  private readonly follow: CameraFollowSystem;
  private pierCutaway: OcclusionCutaway | null = null;
  private rig!: PlayerRig;
  private readonly sky = new SkyDome(180);
  private art!: NaveArt;
  private colliders!: NaveColliders;
  private readonly cam = new THREE.PerspectiveCamera();
  private mechanism: Mechanism | null = null;
  private popContext: (() => void) | null = null;
  private readingEl: HTMLDialogElement | null = null;
  private axisEdge: -1 | 0 | 1 = 0;
  private recall = 0;
  private leaving = false;
  private ready = false;
  private readonly seenHints = new Set<string>();
  private readonly shot;
  private soundscape?: Ambience;

  constructor(
    game: Game,
    view: string | null,
    private readonly puzzles: NavePuzzles,
    private readonly travel: Ch3Travel,
    sceneName = 'ch3-nave',
    savePoint: { chapterId: string; sceneId: string; chapterComplete?: boolean } | null = { chapterId: 'ch3', sceneId: 'ch3-s1', chapterComplete: false },
  ) {
    super(game);
    this.name = sceneName;
    this.savePoint = view ? null : savePoint;
    this.shot = view ? VIEWS.s1[view] : undefined;
    this.follow = new CameraFollowSystem(this.camera, game.input, {
      physics: this.physics,
      events: game.events,
    });
    this.follow.compressedTargetFramingWeight = cloisterCameraWeight;
    const spawn = v(STAGES.s1.spawn);
    const heading = v(STAGES.s1.look).sub(spawn);
    this.follow.yaw = Math.atan2(-heading.x, -heading.z);
    this.follow.pitch = Math.atan2(heading.y - 1.35, Math.hypot(heading.x, heading.z));
    this.cleanups.push(() => this.follow.dispose());
  }

  private playSfx(key: string, volume = 0.75): void {
    this.soundscape?.play(key, volume);
  }

  private get listener(): AmbienceCtx {
    return { indoor: false, pos: this.rig.body.position, water: this.puzzles.waterLevel };
  }

  override async enter(): Promise<void> {
    if (!this.shot) this.cleanups.push(bindChapterMusic(this.game, 'ch3-s1'));
    await this.game.assets.loadEntries(NAVE_ART_ENTRIES);

    const cfg = STAGES.s1;
    const a = this.atmosphere;
    this.scene.background = new THREE.Color(a.fogColor);
    this.scene.fog = new THREE.FogExp2(a.fogColor, a.fogDensity * 0.82);
    this.scene.add(new THREE.HemisphereLight(0xb8ccd8, 0x5c686e, a.hemiIntensity * 1.2));
    const sun = new THREE.DirectionalLight(a.sunColor, a.sunIntensity);
    sun.position.set(...a.sunDirection);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe0ea, 0.9);
    fill.position.set(12, 16, 18);
    this.scene.add(fill);

    const chapel = buildChapelIsland(this.physics, true);
    this.scene.add(chapel);
    const piers = chapel.getObjectByName(CLOISTER_PIERS);
    if (piers) this.pierCutaway = new OcclusionCutaway(piers);
    this.follow.sightlineColliders = this.physics.colliders.filter((c) => c.name === CLOISTER_PIERS);
    this.colliders = addNaveColliders(this.physics);
    this.colliders.sync(this.puzzles);

    this.art = new NaveArt(this.game.assets, this.puzzles);
    this.scene.add(this.art.root);

    if (this.game.assets.has(SKY_CLOUDS_KEY)) {
      this.sky.setClouds(this.game.assets.getTexture(SKY_CLOUDS_KEY));
    }
    this.sky.applyAtmosphere(a);
    this.scene.add(this.sky);

    this.rig = createPlayer(
      this.game,
      this.physics,
      v(cfg.spawn).add(new THREE.Vector3(0, 0.1, 0)),
      () => this.follow.moveYaw,
    );
    this.rig.entity.add(new Footsteps(this.game, this.rig, 'ch3-s1', (p, ground) => ({
      room: p.z > -30 ? 'nave' : undefined,
      surface: ground === this.colliders.bargeDeck ? 'wood' : undefined,
      waterLevel: this.puzzles.inBasin(p) ? this.puzzles.waterLevel : undefined,
      damp: p.y < 0.4,
    })));
    this.entities.add(this.rig.entity);
    this.follow.target = this.rig.entity.object3D;
    if (this.shot) this.rig.visual.visible = false;

    this.physics.killY = -1.6;
    this.physics.onFallOut = () => void this.rig.controller.teleportTo(v(CLOISTER_SAFE));

    if (!this.shot) this.soundscape = Ambience.forScene(this.game, 'ch3-s1');
    const AMBIENT = this.soundscape?.initialMix(this.listener) ?? [];
    if (!this.shot) {
      for (const [key, vol] of AMBIENT) {
        this.soundscape?.startLoop(key, vol);
      }
    }

    this.game.ui.hud.show();
    this.game.ui.hud.setLocation('沉钟屿 · 沉廊泊口');
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.setPuzzleBar(null);
    this.follow.snap();
    this.positionCamera(0);
    this.ready = true;
  }

  private enterMechanism(id: Mechanism): void {
    const [eye, target] = CAMERAS[id];
    this.mechanism = id;
    this.cam.position.copy(v(eye));
    this.cam.lookAt(v(target));
    this.follow.enterPuzzleView(this.cam, { fov: 55, freeLook: false });
    this.rig.controller.locked = true;
    this.rig.controller.halt();
    const moveX = this.game.input.getAxis('moveX');
    this.axisEdge = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;
    this.popContext = this.game.input.pushContext('puzzle');
    this.game.ui.hud.setPrompt(null);
  }

  private exitMechanism(): void {
    if (!this.mechanism) return;
    this.mechanism = null;
    this.rig.controller.locked = false;
    this.popContext?.();
    this.popContext = null;
    this.game.ui.hud.setPuzzleBar(null);
    this.follow.exitPuzzleView();
  }

  private openReading(title: string, lines: readonly string[]): void {
    this.closeReading();
    this.rig.controller.locked = true;
    this.rig.controller.halt();
    const dlg = document.createElement('dialog');
    dlg.className = 'journal-panel';
    dlg.style.color = 'var(--ui-text)';
    dlg.dataset.ui = '';
    const heading = document.createElement('h2');
    heading.className = 'journal-title';
    heading.textContent = title;
    dlg.append(heading);
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = line;
      dlg.append(p);
    }
    const close = document.createElement('button');
    close.className = 'menu-btn';
    close.textContent = '合上（Tab / 空格 / 右键）';
    close.onclick = () => dlg.close();
    dlg.append(close);
    this.game.container.append(dlg);
    const pop = this.game.input.pushContext('reading');
    const offPause = this.game.events.on('game:pause', () => dlg.close());
    dlg.addEventListener('close', () => {
      offPause();
      pop();
      dlg.remove();
      this.readingEl = null;
      this.rig.controller.locked = false;
    }, { once: true });
    this.readingEl = dlg;
    this.game.ui.hud.setPrompt(null);
    dlg.showModal();
  }

  private closeReading(): void {
    if (!this.readingEl) return;
    this.readingEl.close();
  }

  private showJournal(): void {
    const entries: string[] = [];
    if (this.puzzles.gateOpen) {
      entries.push('北侧防浪石闸门已经升起，沿石阶往上可前往听钟坪与沉碑廊。');
    } else if (!this.puzzles.bargeAtSlot) {
      entries.push('东回廊的三档潮汐闸可控制中殿水位。退到低潮后，或许能推走石槽里的修缮浮驳。');
    } else if (!this.puzzles.mirrorAligned) {
      entries.push('浮驳已入天光石槽。切到中潮时，浮驳甲板正好与东侧登船栈桥齐平，可以登驳调镜。');
    } else {
      entries.push('铜镜已对准北拱高处的光感透镜，切到高潮让浮驳升起即可接住穹顶天光。');
    }
    if (this.puzzles.clueRead) {
      entries.push('【西侧廊柱】半截泡白的麻绳还系在旧缆桩上，石缝里卡着裂开的「苇」字木匣——父亲的船在这里停过，备用棱镜已经不在匣里。');
    }
    this.soundscape?.play('sfx-paper-open', 0.57);
    this.openReading('沉廊泊口 · 记录', entries);
  }

  private showHint(): void {
    const p = this.puzzles;
    const [key, msg]: [string, string] = p.gateOpen
      ? ['gate', '北侧防浪石闸门已开，沿北阶走向出口即可进入下一幕。']
      : !p.bargeAtSlot
        ? p.tide === 'low'
          ? ['barge-low', '中殿已退水，下到石槽把修缮浮驳推到天光正下方。']
          : ['barge-sluice', '先在东回廊操作三档潮汐闸，退到低潮就能下中殿推浮驳。']
        : !p.mirrorAligned
          ? p.tide === 'mid'
            ? ['mirror-mid', '沿东侧木栈桥走上浮驳，用 A / D 或 Q / E 旋转铜镜对准北拱高处透镜。']
            : ['mirror-sluice', '切到中潮，浮驳会升至与东侧栈桥齐平，可登驳调整铜镜。']
          : p.tide === 'high'
            ? ['beam-high', '天光正射向北拱光感锁，稍等石闸门开启。']
            : ['beam-sluice', '铜镜已对准，回到东回廊把潮汐闸切到高潮即可接通天光。'];
    if (this.savePoint && !this.seenHints.has(key)) {
      this.seenHints.add(key);
      this.game.save.addHintUsed();
      this.game.save.flush();
    }
    this.game.ui.hud.toast(msg);
  }

  private updateMechanism(): void {
    const { input, ui } = this.game;
    if (input.consumePressed('exitPuzzle')) {
      this.axisEdge = 0;
      this.exitMechanism();
      return;
    }
    if (input.consumePressed('hint')) this.showHint();

    // Support both native Q/E (partPrev/partNext) and A/D (moveX rising edge)
    const moveX = input.getAxis('moveX');
    const rawAxis = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;
    const axisStep = rawAxis !== 0 && rawAxis !== this.axisEdge ? rawAxis : 0;
    this.axisEdge = rawAxis;
    const stepDir: -1 | 0 | 1 = input.consumePressed('partPrev')
      ? -1
      : input.consumePressed('partNext')
        ? 1
        : axisStep;

    if (this.mechanism === 'sluice') {
      const p = this.puzzles;
      const tierStr = TIDE_TIERS.map((t) => (t === p.tide ? `【${TIDE_LABELS[t]}】` : TIDE_LABELS[t])).join(' · ');
      const stateStr = p.tideTransitioning ? '（蓄退水中…）' : '';
      ui.hud.setPuzzleBar(`三档潮汐闸\u3000${tierStr}${stateStr}\u3000|\u3000Q / E 切档 · R 重置 · Tab / 右键 退出`);
      const prev = p.waterLevel;
      if (stepDir !== 0 && p.cycleTide(stepDir)) {
        const rising = TIDE_TIERS.indexOf(p.tide) > (prev < 0.5 ? 0 : prev < 1.4 ? 1 : 2);
        this.playSfx(rising ? 'sfx-tide-rise' : 'sfx-tide-fall', 0.7);
      }
      if (input.consumePressed('resetPuzzle')) {
        p.reset();
        this.colliders.sync(p);
        ui.hud.toast('已重置潮汐与浮驳位置');
      }
      return;
    }

    if (this.mechanism === 'mirror') {
      const p = this.puzzles;
      if (input.consumePressed('resetPuzzle')) {
        p.resetMirror();
        this.playSfx('sfx-mirror-click', 0.45);
      } else if (stepDir !== 0 && p.rotateMirror(stepDir)) {
        this.playSfx('sfx-mirror-click', 0.75);
      }
      const status = p.mirrorAligned ? '已对准北拱透镜' : `偏转 ${p.mirrorStep * 60}°`;
      ui.hud.setPuzzleBar(`浮驳铜镜\u3000${status}\u3000|\u3000A / D 或 Q / E 旋转 · R 重置 · Tab / 右键 退出`);
    }
  }

  private explore(): void {
    const { input, ui } = this.game;
    if (this.shot || this.leaving) return;
    if (input.consumePressed('hint')) this.showHint();
    if (input.consumePressed('journal')) {
      this.showJournal();
      return;
    }

    const pos = this.rig.body.position;
    const p = this.puzzles;
    const near = (pt: Point, r = 2.1): boolean => pos.distanceToSquared(v(pt)) < r * r;
    const use = (label: string, act: () => void): void => {
      ui.hud.setPrompt(`E\u3000${label}`);
      if (input.consumePressed('interact')) act();
    };

    // 1. Sluice Wheel on East Cloister
    if (near(SLUICE_CONTROL, 2.3)) {
      use(`操作三档潮汐闸（当前：${TIDE_LABELS[p.tide]}）`, () => this.enterMechanism('sluice'));
      return;
    }

    // 2. Grounded Repair Barge push at Low Tide
    if (p.canPushBarge && near(p.bargePushPos, 2.8)) {
      use('推动浮驳入天光石槽', () => {
        if (p.pushBarge()) {
          this.playSfx('sfx-raft-float', 0.7);
          ui.hud.toast('浮驳沿石槽滑向天光下方……');
        }
      });
      return;
    }

    // 3. Copper Mirror on floating barge at Mid Tide
    if (p.canBoardBarge && near(p.mirrorControlPos, 2.5)) {
      use(p.mirrorAligned ? '查看铜镜（已对准北拱）' : '调整铜镜朝向', () => this.enterMechanism('mirror'));
      return;
    }

    // 4. Father's Broken Rope & 「苇」 Crate in West Aisle (Low Tide)
    if (near(CLUE_POS, 2.6)) {
      use('查看断缆与「苇」字木匣', () => {
        p.clueRead = true;
        playFoley(this.game.audio, 'timber', 0.38, 1.28);
        this.openReading('西侧廊柱 · 断缆与木匣', [
          '潮退之后，浸白的断缆从石柱缆桩垂在湿滑的石板上——绳口是被浪扯断的，不是解开的。',
          '旁边石缝里卡着一只磕裂的木匣，匣盖上还认得出「苇」字。匣子空着，备用棱镜不在这里。',
          '「爸把船靠过这儿……他带着棱镜继续往北走了。」',
        ]);
      });
      return;
    }

    // 5. Locked Wave-Lock Gate hint
    if (!p.gateOpen && near(GATE_POS, 2.8)) {
      use('查看防浪石闸门', () => {
        ui.hud.toast('石闸门被上方高拱的光感锁封住，需要接通穹顶天光。');
      });
      return;
    }

    // 6. North Stair Exit to S2
    const exitPt = STAGES.s1.exit;
    if (p.gateOpen && exitPt && near(exitPt, 2.9)) {
      use('前往听钟坪与沉碑廊', () => {
        this.leaving = true;
        this.travel('s2');
      });
      return;
    }

    ui.hud.setPrompt(null);
  }

  override fixedUpdate(dt: number): void {
    if (!this.ready) return;
    if (this.readingEl) {
      if (
        this.game.input.consumePressed('exitPuzzle')
        || this.game.input.consumePressed('journal')
        || this.game.input.consumePressed('advance')
      ) {
        this.closeReading();
      }
      return;
    }

    const events = this.puzzles.fixedUpdate(dt);
    this.soundscape?.update(dt, this.listener, {
      'sfx-raft-push-loop': this.puzzles.bargeMoving ? 0.55 : 0,
      'sfx-beam-hum-loop': this.puzzles.beamActive && !this.puzzles.gateOpen ? 0.36 : 0,
    });
    this.colliders.sync(this.puzzles);

    if (events.bargeJustLocked) {
      this.playSfx('sfx-raft-lock', 0.85);
      this.game.ui.hud.toast('浮驳已卡入天光石槽，可切中潮登驳调镜。');
    }
    if (events.beamJustConnected) {
      this.playSfx('sfx-beam-connect', 0.85);
      this.game.ui.hud.toast('浮驳铜镜接住穹顶天光，光束射向北拱！');
    }
    if (events.gateJustOpened) {
      this.playSfx('sfx-gate-open', 0.9);
      this.game.ui.hud.toast('防浪石闸门缓缓升起，通往北阶的路打开了。');
    }

    if (this.mechanism) {
      this.updateMechanism();
      return;
    }

    if (this.shot || this.leaving) return;

    this.entities.fixedUpdate(dt);
    this.physics.step(dt);
    this.rig.body.afterPhysics();

    // Cold-water recall if water rises over Xi in the sunken nave or west aisle
    if (this.recall > 0) {
      this.recall -= dt;
    } else if (this.puzzles.isColdWater(this.rig.body.position)) {
      this.playSfx('sfx-splash-cold', 0.61);
      void this.rig.controller.teleportTo(v(CLOISTER_SAFE));
      this.rig.controller.halt();
      this.game.ui.hud.toast(t('ch1.common.tide_return'));
      this.recall = 1.2;
    }

    this.explore();
  }

  override update(dt: number, alpha: number): void {
    if (!this.ready) return;
    this.entities.update(dt, alpha);
    this.art.sync(this.puzzles, dt);
    this.sky.update(dt);
    this.sky.follow(this.camera);
    this.positionCamera(dt);
  }

  private positionCamera(dt: number): void {
    if (!this.shot) {
      this.follow.update(dt);
      this.pierCutaway?.update(dt, this.camera, this.rig.entity.object3D.position, this.follow.modeName === 'explore' && !this.follow.eyeActive);
      return;
    }
    this.camera.position.copy(v(this.shot[0]));
    this.camera.lookAt(v(this.shot[1]));
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
  }

  override exit(): void {
    this.ready = false;
    this.pierCutaway?.reset();
    this.closeReading();
    this.exitMechanism();
    this.soundscape?.stop(0.35);
    this.art?.dispose();
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.setPuzzleBar(null);
    this.game.ui.hud.hide();
    if (!this.leaving) this.game.ui.fade.set(0);
    for (const root of this.entities.clear()) disposeObject3D(root, { keep: this.game.assets.sharedResources() });
    this.physics.clear();
    const loaded = new Set(this.game.assets.loadedGroups);
    for (const e of NAVE_ART_ENTRIES) {
      if (e.group !== 'common' && !loaded.has(e.group)) this.game.assets.unload(e.key);
    }
  }
}
