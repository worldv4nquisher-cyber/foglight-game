import * as THREE from 'three';
import type { Game } from '@/core/Game';
import { Ambience, type AmbienceCtx } from '@/levels/ambience';
import { t } from '@/content/text';
import { ATMOSPHERE_PRESETS } from '@/config/atmosphere';
import { disposeObject3D } from '@/core/dispose';
import { createPlayer, type PlayerRig } from '@/entities/createPlayer';
import { EntityManager } from '@/entities/EntityManager';
import { Footsteps } from '@/systems/audio/footsteps';
import { BaseScene } from '@/scenes/BaseScene';
import { CameraFollowSystem } from '@/systems/CameraFollowSystem';
import { PhysicsSystem } from '@/systems/PhysicsSystem';
import { bindChapterMusic } from '@/systems/audio/music';
import { SkyDome, SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { v } from '@/levels/ch2/geometry';
import { buildChapelIsland, inWatchHouse } from './chapel';
import { STAGES, VIEWS, type Point } from './layout';
import type { Ch3Travel } from './NaveScene';
import {
  ALCOVE_SLUICE_POS,
  ALCOVE_STAIR_TOP,
  BASS_BELL_POS,
  BASS_BELL_STAND,
  CHIME_CORD_POS,
  EAST_BELL_POS,
  HOOD_STEPS,
  S1_RETURN_POS,
  S2_BRIDGE_EXIT,
  STELE_CHART_POS,
  TERRACE_SAFE,
  WATCH_LOG_POS,
  WEST_BELL_POS,
  addTerraceColliders,
  type TerraceColliders,
  type TerracePuzzles,
} from './terrace';
import { TERRACE_ART_ENTRIES, TerraceArt } from './terraceArt';

type Mechanism = 'eastHood' | 'westHood';

const CAMERAS: Record<Mechanism, readonly [eye: Point, target: Point]> = {
  eastHood: [[16.8, 16.5, -47.0], [2.5, 13.0, -68.0]],
  westHood: [[-16.8, 17.6, -55.8], [-0.5, 13.0, -68.5]],
};

export class TerraceScene extends BaseScene {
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
  private rig!: PlayerRig;
  private readonly sky = new SkyDome(220);
  private readonly shot;
  private soundscape?: Ambience;
  private readonly cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

  private colliders!: TerraceColliders;
  private art!: TerraceArt;
  private ready = false;
  private leaving = false;
  private mechanism: Mechanism | null = null;
  private axisEdge: -1 | 0 | 1 = 0;
  private popContext: (() => void) | null = null;
  private readingEl: HTMLElement | null = null;
  private readingOnClose: (() => void) | null = null;
  private coldCooldown = 0;
  private readonly seenHints = new Set<string>();

  constructor(
    game: Game,
    view: string | null,
    private readonly puzzles: TerracePuzzles,
    private readonly travel: Ch3Travel,
    sceneName = 'ch3-terrace',
    savePoint: { chapterId: string; sceneId: string; chapterComplete?: boolean } | null = { chapterId: 'ch3', sceneId: 'ch3-s2', chapterComplete: false },
  ) {
    super(game);
    this.name = sceneName;
    this.savePoint = view ? null : savePoint;
    this.shot = view ? VIEWS.s2[view] : undefined;

    const spawn = v(STAGES.s2.spawn);
    this.follow = new CameraFollowSystem(this.camera, game.input, {
      physics: this.physics,
      events: game.events,
    });
    const heading = v(STAGES.s2.look).sub(spawn);
    this.follow.yaw = Math.atan2(-heading.x, -heading.z);
    this.follow.pitch = Math.atan2(heading.y - 1.35, Math.hypot(heading.x, heading.z));
    this.cleanups.push(() => this.follow.dispose());
  }

  private get listener(): AmbienceCtx {
    return { indoor: false, pos: this.rig.body.position, water: this.puzzles.alcoveWaterLevel };
  }

  override async enter(): Promise<void> {
    if (!this.shot) this.cleanups.push(bindChapterMusic(this.game, 'ch3-s2'));
    await this.game.assets.loadEntries(TERRACE_ART_ENTRIES);

    const a = this.atmosphere;
    this.scene.background = new THREE.Color(a.fogColor);
    this.scene.fog = new THREE.FogExp2(a.fogColor, a.fogDensity * 0.85);
    this.scene.add(new THREE.HemisphereLight(0xb8ccd8, 0x5c686e, a.hemiIntensity * 1.2));
    const sun = new THREE.DirectionalLight(a.sunColor, a.sunIntensity);
    sun.position.set(...a.sunDirection);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe0ea, 0.9);
    fill.position.set(18, 24, 12);
    this.scene.add(fill);

    // Playable S2 geometry + dynamic colliders + dynamic bell/fog/bridge art
    this.scene.add(buildChapelIsland(this.physics, false, true));
    this.colliders = addTerraceColliders(this.physics);
    this.colliders.sync(this.puzzles);

    this.art = new TerraceArt(this.game.assets, this.puzzles);
    this.scene.add(this.art.root);

    if (this.game.assets.has(SKY_CLOUDS_KEY)) {
      this.sky.setClouds(this.game.assets.getTexture(SKY_CLOUDS_KEY));
    }
    this.sky.applyAtmosphere(a);
    this.scene.add(this.sky);

    this.rig = createPlayer(
      this.game,
      this.physics,
      v(STAGES.s2.spawn).add(new THREE.Vector3(0, 0.1, 0)),
      () => this.follow.moveYaw,
    );
    this.rig.entity.add(new Footsteps(this.game, this.rig, 'ch3-s2', (p, ground) => {
      if (ground === this.colliders.spectralBridgeDeck) return { surface: 'wood' };
      if (inWatchHouse(p)) return { room: 'short' };
      if (this.puzzles.inAlcove(p) && p.y < ALCOVE_STAIR_TOP[1]) {
        return { room: 'tower', waterLevel: this.puzzles.alcoveWaterLevel, damp: true };
      }
      return {};
    }));
    this.entities.add(this.rig.entity);
    this.follow.target = this.rig.entity.object3D;
    if (this.shot) this.rig.visual.visible = false;

    this.physics.killY = -1.4;
    this.physics.onFallOut = () => {
      void this.rig.controller.teleportTo(v(TERRACE_SAFE));
      this.game.ui.hud.toast(t('ch1.common.tide_return'));
    };

    if (!this.shot) this.soundscape = Ambience.forScene(this.game, 'ch3-s2');
    const AMBIENT = this.soundscape?.initialMix(this.listener) ?? [];
    if (!this.shot) {
      for (const [key, vol] of AMBIENT) {
        this.soundscape?.startLoop(key, vol);
      }
    }

    this.game.ui.hud.show();
    this.game.ui.hud.setLocation('沉钟屿 · 听钟坪与沉碑廊');
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.setPuzzleBar(null);
    if (!this.shot) {
      this.game.ui.hud.toast('登上听钟坪。浓雾封住了通往灯塔的断桥，先去西侧值班石室与沉碑廊看看。');
    }

    this.cleanups.push(this.game.events.on('game:pause', () => this.closeReading()));

    this.follow.snap();
    this.positionCamera(0);
    this.ready = true;
  }

  private playSfx(key: string, volume = 0.72): void {
    this.soundscape?.play(key, volume);
  }

  private bellPan(point: Point): number {
    const direction = v(point).sub(this.rig.body.position).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    return 0.58 * direction.dot(right);
  }

  private bassStrike(solo: boolean): void {
    const pan = this.bellPan(BASS_BELL_POS);
    if (this.puzzles.bassBellFree) {
      this.soundscape?.play('sfx-tide-bell-ring', solo ? 0.84 : 0.71, 0.67, pan);
    } else {
      this.soundscape?.play('sfx-tide-bell-clapper', 0.47, 0.61, pan);
      this.soundscape?.play('sfx-splash-cold', 0.23, 0.82, pan);
    }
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
    this.axisEdge = 0;
    this.follow.exitPuzzleView();
    this.rig.controller.locked = false;
    this.popContext?.();
    this.popContext = null;
    this.game.ui.hud.setPrompt(null);
  }

  private openReading(title: string, paragraphs: readonly string[], onClose?: () => void): void {
    this.closeReading();
    const el = document.createElement('div');
    el.className = 'journal-panel';
    el.dataset.ui = '';

    const h = document.createElement('h2');
    h.textContent = title;
    el.appendChild(h);

    for (const line of paragraphs) {
      const p = document.createElement('p');
      p.textContent = line;
      el.appendChild(p);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ui-btn';
    btn.textContent = '收起（Tab / 右键 / 空格）';
    btn.addEventListener('click', () => this.closeReading());
    el.appendChild(btn);

    this.game.container.appendChild(el);
    this.readingEl = el;
    this.readingOnClose = onClose ?? null;
    this.rig.controller.locked = true;
    this.rig.controller.halt();
    this.popContext = this.game.input.pushContext('reading');
    document.exitPointerLock?.();
    this.game.ui.hud.setPrompt(null);
  }

  private closeReading(): void {
    if (!this.readingEl) return;
    const cb = this.readingOnClose;
    this.readingOnClose = null;
    this.readingEl.remove();
    this.readingEl = null;
    this.rig.controller.locked = false;
    this.popContext?.();
    this.popContext = null;
    cb?.();
  }

  private openJournal(): void {
    const entries: string[] = [
      '【听钟坪与沉碑廊】',
      this.puzzles.logRead
        ? '· 沈婆婆值班日志：腊月初三夜，父亲借来苇婶的备用棱镜在此避雾，留下一只停摆的铜壳怀表后独自划向北边外礁；三天后退潮时，南口漂回半块灰蓝漆船板。'
        : '· 西侧旧值班石室里似乎还亮着一点昏灯，进去看看守钟人留下的记录。',
      this.puzzles.steleRead
        ? '· 沉碑廊航道钟谱：排空东下方低音大钟石龛的积水，将东、西两座石砌传声罩转对望海亭，拉响连动钟绳，三钟合鸣可震开断桥浓雾。'
        : '· 沉碑廊的石碑上刻着旧航道与三钟方位的图案。',
      `· 当前进度：低音钟石龛（${this.puzzles.bassBellFree ? '已排空' : '浸水中'}）｜东崖传声罩（${this.puzzles.eastAligned ? '已对准望海亭' : '偏离'}）｜西拱传声罩（${this.puzzles.westAligned ? '已对准望海亭' : '偏离'}）｜断桥浓雾（${this.puzzles.bridgeWalkable ? '已震散显桥' : '封锁中'}）`,
    ];
    this.soundscape?.play('sfx-paper-open', 0.57);
    this.openReading('汐的记录 · 听钟坪', entries);
  }

  private showHint(): void {
    const p = this.puzzles;
    const [key, msg]: [string, string] = !p.bassBellFree
      ? ['bass', '提示：东侧楼梯口旁的石龛水闸可排空低音大钟下方的积水，让大钟脱离水面。']
      : !p.eastAligned
        ? ['east', '提示：去东崖高音铜钟处转动石砌传声罩，让瞄准线对准北面望海亭断桥。']
        : !p.westAligned
          ? ['west', '提示：去西拱中音铜钟处转动石砌传声罩，让瞄准线对准北面望海亭断桥。']
          : !p.bridgeRevealed
            ? ['chime', '提示：三钟皆已就绪！到北面望海亭拉响连动钟绳，震散断桥浓雾。']
            : ['bridge', '提示：浓雾退开，雾中旧桥已现形——沿桥走过海峡，前往北崖沉钟灯塔。'];
    if (this.savePoint && !this.seenHints.has(key)) {
      this.seenHints.add(key);
      this.game.save.addHintUsed();
      this.game.save.flush();
    }
    this.game.ui.hud.toast(msg);
  }

  private updateMechanism(): void {
    const { input, ui } = this.game;
    const m = this.mechanism;
    if (!m) return;

    if (input.consumePressed('exitPuzzle')) {
      this.exitMechanism();
      return;
    }

    const moveX = input.getAxis('moveX');
    const rawAxis = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;
    const axisStep = rawAxis !== 0 && rawAxis !== this.axisEdge ? rawAxis : 0;
    this.axisEdge = rawAxis;
    const stepDir: -1 | 0 | 1 = input.consumePressed('partPrev')
      ? -1
      : input.consumePressed('partNext')
        ? 1
        : axisStep;

    if (m === 'eastHood') {
      if (stepDir !== 0) {
        this.puzzles.stepEastHood(stepDir);
        this.soundscape?.play('sfx-dial-click', 0.63, 1.12);
        if (this.puzzles.eastAligned) {
          this.game.ui.hud.toast('东崖传声罩已对准望海亭断桥！');
        }
      }
      if (input.consumePressed('resetPuzzle')) {
        this.puzzles.resetEastHood();
        this.playSfx('sfx-mirror-click', 0.5);
      }
      const status = this.puzzles.eastAligned
        ? '已对准望海亭断桥'
        : `刻度 ${this.puzzles.eastHoodStep + 1} / ${HOOD_STEPS}`;
      ui.hud.setPrompt(`东崖高音钟传声罩\u3000${status}\u3000|\u3000Q / E 或 A / D 旋转 · R 重置 · Tab / 右键 退出`);
    } else {
      if (stepDir !== 0) {
        this.puzzles.stepWestHood(stepDir);
        this.soundscape?.play('sfx-dial-click', 0.63, 0.88);
        if (this.puzzles.westAligned) {
          this.game.ui.hud.toast('西拱传声罩已对准望海亭断桥！');
        }
      }
      if (input.consumePressed('resetPuzzle')) {
        this.puzzles.resetWestHood();
        this.playSfx('sfx-mirror-click', 0.5);
      }
      const status = this.puzzles.westAligned
        ? '已对准望海亭断桥'
        : `刻度 ${this.puzzles.westHoodStep + 1} / ${HOOD_STEPS}`;
      ui.hud.setPrompt(`西拱中音钟传声罩\u3000${status}\u3000|\u3000Q / E 或 A / D 旋转 · R 重置 · Tab / 右键 退出`);
    }
  }

  private updateExploreInteractions(): void {
    const { input, ui } = this.game;
    const pos = this.rig.body.position;
    const p = this.puzzles;

    if (input.consumePressed('hint')) {
      this.showHint();
    }
    if (input.consumePressed('journal')) {
      this.openJournal();
      return;
    }

    // 1. S2 Exit across the materialized spectral bridge -> S3 Bell-Tower Lighthouse
    if (p.bridgeWalkable && pos.distanceTo(v(S2_BRIDGE_EXIT)) < 2.6) {
      ui.hud.setPrompt(`E\u3000前往${STAGES.s3.title}`);
      if (input.consumePressed('interact')) {
        this.leaving = true;
        this.travel('s3');
      }
      return;
    }

    // 2. Return to S1 Sunken Nave at top of south stairs
    if (pos.distanceTo(v(S1_RETURN_POS)) < 2.2) {
      ui.hud.setPrompt(`E\u3000返回${STAGES.s1.title}`);
      if (input.consumePressed('interact')) {
        this.leaving = true;
        this.travel('s1');
      }
      return;
    }

    // 3. Lookout Pavilion Master Chime Pull-Cord
    if (pos.distanceTo(v(CHIME_CORD_POS)) < 2.6) {
      if (p.chimeActive) {
        ui.hud.setPrompt('三钟正在合鸣……');
      } else if (p.bridgeRevealed) {
        ui.hud.setPrompt('E\u3000再次拉响三钟连动钟绳');
      } else {
        ui.hud.setPrompt('E\u3000拉响三钟连动钟绳（震雾显桥）');
      }
      if (!p.chimeActive && input.consumePressed('interact')) {
        p.pullChimeCord();
        this.soundscape?.play('sfx-tide-bell-ring', 0.59, 1.25, this.bellPan(EAST_BELL_POS));
        if (!p.bassBellFree) {
          ui.hud.toast('东、西两钟鸣响，但下方低音大钟浸在海水中发闷——先排空石龛积水。');
        } else if (!p.eastAligned || !p.westAligned) {
          const miss = [
            !p.eastAligned ? '东崖传声罩' : '',
            !p.westAligned ? '西拱传声罩' : '',
          ].filter(Boolean).join('与');
          ui.hud.toast(`三钟齐鸣，但声波未能汇于断桥——请调整${miss}对准望海亭。`);
        } else {
          ui.hud.toast('三座报雾钟清越合鸣，冷白雾环正朝望海亭断桥交汇！');
        }
      }
      return;
    }

    // 4. Alcove Tide Sluice Wheel (terrace top overlooking bass bell stairs)
    if (pos.distanceTo(v(ALCOVE_SLUICE_POS)) < 2.6) {
      const label = p.alcoveDrained
        ? (p.alcoveTransitioning ? '石龛正在排水……' : 'E\u3000关闭石龛水闸（回灌海水）')
        : (p.alcoveTransitioning ? '石龛正在蓄水……' : 'E\u3000打开石龛水闸（排空低音钟积水）');
      ui.hud.setPrompt(label);
      if (input.consumePressed('interact')) {
        const drained = p.toggleAlcoveDrain();
        this.playSfx(drained ? 'sfx-tide-fall' : 'sfx-tide-rise', 0.78);
        ui.hud.toast(drained
          ? '石龛水闸开启，积水正从低音大钟下方退去。'
          : '石龛水闸关闭，海水重新灌入低音钟石龛。');
      }
      return;
    }

    // 5. East Cliff High-Tone Bell Acoustic Hood
    if (pos.distanceTo(v(EAST_BELL_POS)) < 4.0) {
      ui.hud.setPrompt(`E\u3000转动东崖高音钟传声罩（${p.eastAligned ? '已对准' : '未对准'}）`);
      if (input.consumePressed('interact')) {
        this.enterMechanism('eastHood');
      }
      return;
    }

    // 6. West Bastion Mid-Tone Bell Acoustic Hood
    if (pos.distanceTo(v(WEST_BELL_POS)) < 4.1) {
      ui.hud.setPrompt(`E\u3000转动西拱中音钟传声罩（${p.westAligned ? '已对准' : '未对准'}）`);
      if (input.consumePressed('interact')) {
        this.enterMechanism('westHood');
      }
      return;
    }

    // 7. Lower Tidal Alcove Bass Bell (up-close inspection / test strike)
    if (pos.distanceTo(v(BASS_BELL_STAND)) < 3.0) {
      ui.hud.setPrompt(p.bassBellFree ? 'E\u3000试敲低音大钟（已悬空）' : 'E\u3000试敲低音大钟（浸水中）');
      if (input.consumePressed('interact')) {
        this.art.triggerBassSoloRing();
        this.bassStrike(true);
        if (p.bassBellFree) {
          ui.hud.toast('低音大钟完全悬空，浑厚长鸣回荡在海峡上空。');
        } else {
          ui.hud.toast('钟底半浸在海水里，只发出沉闷水声——回到露台打开石龛水闸排水。');
        }
      }
      return;
    }

    // 8. Watch House Desk — Shen Po's Watch Logbook & Father's Stopped Pocket Watch
    if (pos.distanceTo(v(WATCH_LOG_POS)) < 2.8) {
      ui.hud.setPrompt('E\u3000翻阅沈婆婆值班日志与铜壳怀表');
      if (input.consumePressed('interact')) {
        const firstRead = !p.logRead;
        p.logRead = true;
        this.soundscape?.play('sfx-paper-flip', 0.6);
        this.openReading(
          '沈婆婆的值班日志与停摆怀表',
          [
            '桌面上摊着一本边角起毛的油布值班簿，旁边压着一只停在三点十分的旧铜壳怀表——是父亲常年带在身上的那一只。',
            '「腊月初三，暴雾。老林带了苇婶的备用棱镜把船靠进沉廊。我劝他外海已起大浪，连三座报雾钟都穿不出去，他只说『外礁不亮，雾就会一路压进群岛』。」',
            '「天没亮他就独自划向北边的外礁，把停摆的怀表留在了桌上。」',
            '「十二月六日，退潮。南口漂回来半块刷着灰蓝漆的船板。我没有去捞。」',
          ],
          firstRead
            ? () => {
                this.game.ui.hud.toast('汐轻声道：「……那只是别人的船板。」');
              }
            : undefined,
        );
      }
      return;
    }

    // 9. Stele Cloister — Carved Sea-Lane Bell Chart
    if (pos.distanceTo(v(STELE_CHART_POS)) < 2.8) {
      ui.hud.setPrompt('E\u3000查看沉碑廊航道钟谱');
      if (input.consumePressed('interact')) {
        p.steleRead = true;
        this.openReading('沉碑廊 · 航道三钟石刻', [
          '风化的海难纪念碑背面，刻着旧守钟人留下的三钟合鸣图谱：',
          '一、潮退显钟——先开东侧石龛水闸排空潮水，使低音大钟完全悬空，方能发声。',
          '二、石罩定向——将东崖高音钟与西拱中音钟的石砌传声罩皆转对北面望海亭。',
          '三、三钟合鸣——立于望海亭拉响连动钟绳，三道声波在断桥上空交汇，可震散浓雾、显出通往灯塔的旧桥。',
        ]);
      }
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
    this.soundscape?.update(dt, this.listener);
    this.colliders.sync(this.puzzles);

    if (events.alcoveJustDrained) {
      this.game.ui.hud.toast('石龛积水已排空，低音大钟完全悬空，可以清越共鸣了。');
    }
    if (events.chimeMidHit) {
      this.soundscape?.play('sfx-tide-bell-ring', 0.58, 1, this.bellPan(WEST_BELL_POS));
    }
    if (events.chimeBassHit) this.bassStrike(false);
    if (events.bridgeJustRevealed) {
      this.playSfx('sfx-beam-connect', 0.48);
      this.playSfx('sfx-gate-open', 0.54);
      this.game.ui.hud.toast('三道冷白雾环在断桥上空轰然交汇，厚雾退开，昔日旧桥在雾中显形！');
    }
    if (events.bridgeJustWalkable) {
      this.game.ui.hud.toast('雾中旧桥已稳固，可以沿望海亭走过海峡前往沉钟灯塔。');
    }

    if (this.mechanism) {
      this.updateMechanism();
      return;
    }

    if (this.shot || this.leaving) return;

    this.entities.fixedUpdate(dt);
    this.physics.step(dt);
    this.rig.body.afterPhysics();

    // Smooth cold-water recall if Xi wades down into the flooded bass bell alcove
    if (this.coldCooldown > 0) this.coldCooldown -= dt;
    if (this.coldCooldown <= 0 && this.puzzles.isColdAlcoveWater(this.rig.body.position)) {
      this.playSfx('sfx-splash-cold', 0.61);
      this.coldCooldown = 1.5;
      void this.rig.controller.teleportTo(v(ALCOVE_STAIR_TOP));
      this.game.ui.hud.toast(t('ch1.common.tide_return'));
    }

    this.updateExploreInteractions();
  }

  override update(dt: number, alpha: number): void {
    if (!this.ready) return;
    this.entities.update(dt, alpha);
    this.art.sync(this.puzzles, dt, this.mechanism);
    this.positionCamera(dt);
  }

  override exit(): void {
    this.ready = false;
    this.exitMechanism();
    this.closeReading();
    this.soundscape?.stop(0.35);
    this.art?.dispose();
    this.sky.dispose();
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.setPuzzleBar(null);
    this.game.ui.hud.hide();
    if (!this.leaving) this.game.ui.fade.set(0);
    for (const root of this.entities.clear()) disposeObject3D(root, { keep: this.game.assets.sharedResources() });
    this.physics.clear();
    const loaded = new Set(this.game.assets.loadedGroups);
    for (const e of TERRACE_ART_ENTRIES) {
      if (e.group !== 'common' && !loaded.has(e.group)) this.game.assets.unload(e.key);
    }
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
