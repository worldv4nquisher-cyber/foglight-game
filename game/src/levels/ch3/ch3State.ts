import { BellTowerPuzzles } from './bellTower';
import type { Stage } from './layout';
import { NavePuzzles } from './nave';
import { TerracePuzzles } from './terrace';

export type Ch3Stage = Stage;

/** 第三章三个场景共享的运行时谜题状态（跨场景往返时保留，读档 / 新开时按入口重置） */
export class Ch3State {
  nave = new NavePuzzles();
  terrace = new TerracePuzzles();
  tower = new BellTowerPuzzles();

  resetFor(stage: Ch3Stage = 's1'): void {
    this.nave = new NavePuzzles();
    this.terrace = new TerracePuzzles();
    this.tower = new BellTowerPuzzles();
    if (stage !== 's1') this.nave.finish();
    if (stage === 's3') this.terrace.finish();
  }
}
