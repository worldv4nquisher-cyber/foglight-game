<p align="center"><a href="README.md">中文</a> | <a href="README.en.md">English</a></p>

<h1 align="center">Foglight · 雾灯</h1>

<p align="center"><em>You can't see the shore through the fog, but a light can show you the way home.</em></p>

<p align="center">
  <a href="https://worldv4nquisher-cyber.github.io/foglight-game/"><img src="https://img.shields.io/badge/GitHub%20Pages-Online-d7a56d?style=flat-square&amp;logo=github" alt="Play on GitHub Pages"></a>
  <a href="https://threejs.org/"><img src="https://img.shields.io/badge/3D-Three.js-43565f?style=flat-square&amp;logo=threedotjs" alt="3D rendering: Three.js"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/Code-TypeScript-43565f?style=flat-square&amp;logo=typescript" alt="Language: TypeScript"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-43565f?style=flat-square" alt="MIT License"></a>
</p>

<p align="center">
  <a href="https://worldv4nquisher-cyber.github.io/foglight-game/"><img src="docs/images/foglight-hero.webp" alt="Foglight's title and the silhouette of a lighthouse in the rain; click to play" width="960"></a>
</p>

<p align="center">
  <strong><a href="https://worldv4nquisher-cyber.github.io/foglight-game/">▶ Play online</a></strong><br>
  Desktop browser · Keyboard and mouse · All three chapters
</p>

<p align="center">
  <a href="#three-islands-three-lights">Three-chapter journey</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#local-development">Local development</a> ·
  <a href="#credits-and-license">Credits and license</a>
</p>

---

## Finding your way home through the fog

Foglight is a 3D third-person exploration and puzzle game. On islands perpetually shrouded in rain and fog, the lighthouses are going dark one by one. Xi, the lighthouse keeper's daughter, rows home alone. With a storm lantern in hand, she follows her father's letters, journal entries, and belongings to piece together what happened after he left.

Turn mirrors to guide light to places that seem out of reach, and ring tide bells to uncover submerged paths. To make it from one lighthouse to the next, you'll need a sharp eye and the light in your hand.

## Three islands, three lights

| In-game screenshot | Chapter |
| :---: | :--- |
| <img src="docs/images/foglight-chapter-01.webp" alt="Return to Shore: Xi holds her storm lantern on a wooden pier at low tide" width="430"> | **01 · Return to Shore**<br>Make your way from the tidal flats to the keeper's cottage and follow your father's clues to reach Firstwatch Lighthouse. |
| <img src="docs/images/foglight-chapter-02.webp" alt="Rift Bay Village: a fishing harbor, wooden walkways, and hillside houses in the sea mist" width="430"> | **02 · Rift Bay Village**<br>Cross the fishing harbor and Mirror Alley, relaying light between rooftops and walkways to reach Reef Pillar Lighthouse. |
| <img src="docs/images/foglight-chapter-03.webp" alt="Sunken Bell Isle: Xi stands below the bell tower as warm light illuminates the fog bell overhead" width="430"> | **03 · Sunken Bell Isle**<br>Explore a half-submerged chapel, then follow the tides and the tolling bells up to Sunken Bell Lighthouse to finish the journey. |

Start with **New Game**. At the end of the first two chapters, you can go straight to the next one. After finishing Chapter 3, you can watch the credits or revisit your completion record from the main menu. Progress and settings are saved in your current browser; no account is required.

### Details along the way

- **Solve puzzles with light and tides:** Follow reflections, align mirrors, or use changing water levels to bypass blocked routes.
- **Let the islands tell their story:** Letters, belongings, and brief subtitles each offer a clue. Revisit what you've read in your journal.
- **From rain to warm light:** Sea fog, rain, and reflections on the water contrast with the warm glow of the lighthouses. Music, waves, and tolling bells accompany your exploration.
- **Switch viewpoints as you play:** A third-person follow camera tracks you during exploration; fixed viewpoints take over when you operate mechanisms. Adjust visual quality in the settings.

## Controls

Use a desktop browser with **WebGL 2** support (Chrome, Edge, Firefox, or Safari). Click the game to lock the pointer and look around. If pointer lock is unavailable, hold the left mouse button and drag.

| Action | Input |
| --- | --- |
| Move / Jog | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys / Hold <kbd>Shift</kbd> |
| Look closer / Adjust camera distance | Hold the right mouse button / Mouse wheel |
| Interact, read, or operate a mechanism | <kbd>E</kbd> |
| Hint / Journal | <kbd>H</kbd> / <kbd>J</kbd> |
| Pause | <kbd>Esc</kbd> |
| Advance subtitles / Skip a cutscene | Left click or <kbd>Space</kbd> / Hold <kbd>Space</kbd> for about 1 second |

When operating a mechanism, use the mouse or <kbd>A</kbd> / <kbd>D</kbd> to rotate a part. On two-axis mechanisms, use <kbd>W</kbd> / <kbd>S</kbd> to adjust pitch. Hold <kbd>Shift</kbd> for finer adjustments, use <kbd>Q</kbd> / <kbd>E</kbd> or the mouse wheel to switch parts, and press <kbd>R</kbd> to reset. Right-click or press <kbd>Tab</kbd> to leave a mechanism or close the reading view. While reading, turn pages with <kbd>A</kbd> / <kbd>D</kbd> or the left and right arrow keys.

## Local development

**Tech stack:** Three.js / WebGL 2 rendering · TypeScript · Vite · Web Audio API. The project requires **Node.js ≥ 22.18**; GitHub Pages uses Node.js 24.

```bash
git clone https://github.com/worldv4nquisher-cyber/foglight-game.git
cd foglight-game/game
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Runtime assets are included in the repository.

| Run from `game/` | Purpose |
| --- | --- |
| `npm run lint` / `npm run typecheck` | Lint and type-check the code |
| `npm test` | Run the automated verification suite |
| `npm run build` | Type-check and build to `game/dist/` |
| `npm run preview` | Preview the production build at [http://localhost:4173](http://localhost:4173) |

`dist/` uses relative paths. Serve it with a static server instead of opening `index.html` directly. Pushes to `main` trigger the [GitHub Pages workflow](.github/workflows/pages.yml) to build and deploy the game.

### Repository map

| Path | Contents |
| --- | --- |
| [`game/src/levels/`](game/src/levels/) | Scenes, puzzles, and cutscenes across all three chapters |
| [`game/src/`](game/src/) | Game flow, UI, rendering, input, saves, and audio systems |
| [`game/scripts/`](game/scripts/) | Engineering checks and browser smoke tests |
| [`art/`](art/) · [`audio/`](audio/) | Art and audio assets, tools, and licensing information |
| [`docs/`](docs/) · [`qa/`](qa/) | Design documents (**contain spoilers**), historical release notes, and QA tools |

See the [engineering guide](game/docs/engineering.md) for more development details and the [handover guide](HANDOVER.md) for early production records and instructions for downloading art source files.

## Credits and license

Created and designed by [worldv4nquisher-cyber](https://github.com/worldv4nquisher-cyber). Art, programming, and audio were developed by **worldv4nquisher-cyber, Grok Bot, and Devin Bot**.

This repository is licensed under the [MIT License](LICENSE). The Chinese fonts are licensed under the [SIL OFL 1.1](game/public/assets/fonts/OFL.txt), and the VSCO 2 CE samples are dedicated to the public domain under CC0 1.0. See the [art credits](art/CREDITS.md) and [audio credits](audio/CREDITS.md) for asset sources.
