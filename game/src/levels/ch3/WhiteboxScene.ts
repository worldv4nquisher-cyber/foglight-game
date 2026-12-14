import { manifest } from '@/assets/manifest';
import type { Game } from '@/core/Game';
import type { Stage } from './layout';
import { BellTowerPuzzles } from './bellTower';
import { BellTowerScene } from './BellTowerScene';
import { NavePuzzles } from './nave';
import { NaveScene } from './NaveScene';
import { TerracePuzzles } from './terrace';
import { TerraceScene } from './TerraceScene';

function nameFor(stage: Stage): string {
  return `ch3-whitebox-${stage}`;
}

export async function openWhitebox(game: Game, stage: Stage, view: string | null): Promise<void> {
  if (!view) await game.assets.loadEntries(manifest.filter((e) => e.key.startsWith('sfx-step-')));
  const nave = new NavePuzzles();
  const terrace = new TerracePuzzles();
  const tower = new BellTowerPuzzles();
  if (stage !== 's1') nave.finish();
  if (stage === 's3') terrace.finish();
  const travel = (next: Stage): void => {
    void game.scenes.change(nameFor(next));
  };
  game.scenes
    .register(nameFor('s1'), (g) => new NaveScene(g, stage === 's1' ? view : null, nave, travel, nameFor('s1'), null))
    .register(nameFor('s2'), (g) => new TerraceScene(g, stage === 's2' ? view : null, terrace, travel, nameFor('s2'), null))
    .register(nameFor('s3'), (g) => new BellTowerScene(g, stage === 's3' ? view : null, tower, travel, nameFor('s3'), null));
  await game.scenes.change(nameFor(stage));
}
